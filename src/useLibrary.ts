/**
 * Page/widget state. Every machine request is made from a user action and they never overlap: `busy`
 * is held for the whole of an action and requests inside it are awaited one at a time.
 */
import { computed, reactive, ref, watch } from "vue";

import { showConfirmDialog } from "@/composables/useConfirmDialog";
import { useMachineStore } from "@/stores/machine";

import type { AutomationPlan } from "./model/automation";
import { parseMap } from "./model/heightMap";
import { emptyEntry, readTemps, safeImportName, type IndexEntry } from "./model/history";
import { buildRow, sortRows, type LoadState, type MapRow } from "./model/library";
import {
	deleteFromHistory, dirsFor, importExists, importMap, listLibrary, MacroChangedError, readAutomation, readText, saveToHistory, updateIndex, writeAutomation,
	type Listing, type Machine,
} from "./model/machine";
import { saveBlob } from "./download";
import { tr } from "./tr";

export interface Message { type: "success" | "error" | "warning" | "info"; text: string }

const errorText = (e: unknown): string => (e as { message?: string } | null)?.message || String(e);

export function useLibrary() {
	const store = useMachineStore();
	const machine = store as unknown as Machine;

	const listing = ref<Listing | null>(null);
	const loads = reactive<Record<string, LoadState & { stamp: string }>>({});
	const busy = ref(false);
	const progress = ref<{ done: number; total: number } | null>(null);
	const message = ref<Message | null>(null);
	let cancelled = false;

	const connected = computed(() => store.isConnected);
	const model = computed(() => store.model as unknown as {
		boards?: Array<{ firmwareVersion?: string } | null>;
		directories?: { system?: string };
		move?: { compensation?: { file?: string | null } };
	});
	const dirs = computed(() => dirsFor(model.value?.directories?.system));
	const firmware = computed(() => model.value?.boards?.[0]?.firmwareVersion || null);
	const activeFile = computed(() => model.value?.move?.compensation?.file || null);

	const rows = computed<Array<MapRow>>(() => {
		const l = listing.value;
		if (!l) return [];
		return sortRows(l.files.map((f) => buildRow(f, l.index.entries, loads[f.path])));
	});

	watch(connected, (on) => {
		if (!on) {
			listing.value = null;
			for (const k of Object.keys(loads)) delete loads[k];
			cancelled = true;
		}
	});

	const say = (type: Message["type"], text: string): void => { message.value = { type, text }; };

	/** Runs one user action at a time and reports anything it throws. */
	async function run<T>(action: () => Promise<T>): Promise<T | undefined> {
		if (busy.value) return undefined;
		if (!connected.value) { say("error", tr("disconnected")); return undefined; }
		busy.value = true;
		message.value = null;
		cancelled = false;
		try {
			return await action();
		} catch (e) {
			say("error", errorText(e));
			return undefined;
		} finally {
			progress.value = null;
			busy.value = false;
		}
	}

	async function list(): Promise<void> {
		const l = await listLibrary(machine, dirs.value);
		listing.value = l;
		// Forget loaded maps whose file has changed or gone.
		const stamps = new Map(l.files.map((f) => [f.path, `${f.size}/${f.lastModified?.getTime() ?? ""}`]));
		for (const [path, state] of Object.entries(loads)) {
			if (stamps.get(path) !== state.stamp) delete loads[path];
		}
	}

	async function loadOne(path: string): Promise<boolean> {
		if (loads[path]?.map) return true;
		const file = listing.value?.files.find((f) => f.path === path);
		const stamp = `${file?.size ?? ""}/${file?.lastModified?.getTime() ?? ""}`;
		try {
			const parsed = parseMap(await readText(machine, path));
			loads[path] = parsed.ok ? { map: parsed.map, error: null, stamp } : { map: null, error: parsed.error, stamp };
		} catch (e) {
			loads[path] = { map: null, error: errorText(e), stamp };
		}
		return loads[path]?.map !== null;
	}

	/** Loads one after another; a failed file is reported and the rest carry on. */
	async function loadMany(paths: ReadonlyArray<string>): Promise<void> {
		await run(async () => {
			let failed = 0;
			progress.value = { done: 0, total: paths.length };
			for (let i = 0; i < paths.length; i++) {
				if (cancelled) { say("info", tr("cancelled")); return; }
				if (!(await loadOne(paths[i] as string))) failed++;
				progress.value = { done: i + 1, total: paths.length };
			}
			if (failed) say("warning", tr("loadFailed", { n: failed }));
		});
	}

	function cancel(): void { cancelled = true; }

	async function refresh(): Promise<void> {
		await run(list);
	}

	async function save(source: string, note: string, bedOverride: number | null | undefined): Promise<void> {
		await run(async () => {
			const temps = readTemps(store.model);
			const meta = {
				bedTemp: bedOverride === undefined ? temps.bedTemp : bedOverride,
				bedTarget: temps.bedTarget,
				chamberTemp: temps.chamberTemp,
				tempSource: (bedOverride === undefined ? "save" : "user") as IndexEntry["tempSource"],
				tool: temps.tool,
				note,
			};
			let result = await saveToHistory(machine, dirs.value, { source, meta, now: new Date(), allowDuplicate: false });
			if (result.status === "duplicate") {
				const go = await showConfirmDialog(tr("duplicate.title"), tr("duplicate.prompt", { name: result.of }), "mdi-content-duplicate");
				if (!go) { say("info", tr("duplicate.skipped", { name: result.of })); return; }
				result = await saveToHistory(machine, dirs.value, { source, meta, now: new Date(), allowDuplicate: true });
			}
			await list();
			if (result.status === "saved") {
				if (result.indexError) say("warning", tr("savedNoMeta", { name: result.name, error: result.indexError }));
				else say("success", tr("saved", { name: result.name }));
			}
		});
	}

	async function edit(name: string, patch: Partial<IndexEntry>): Promise<void> {
		await run(async () => {
			await updateIndex(machine, dirs.value, (entries) => { entries[name] = { ...emptyEntry(), ...entries[name], ...patch }; });
			await list();
		});
	}

	async function remove(row: MapRow): Promise<void> {
		if (row.file.folder !== "history") return;
		await run(async () => {
			const go = await showConfirmDialog(tr("delete.title"), tr("delete.prompt", { name: row.file.path }), "mdi-delete");
			if (!go) return;
			await deleteFromHistory(machine, dirs.value, row.file.name);
			delete loads[row.file.path];
			await list();
			say("success", tr("delete.done", { name: row.file.name }));
		});
	}

	async function importFile(file: File): Promise<void> {
		await run(async () => {
			const text = await file.text();
			const name = safeImportName(file.name);
			const parsed = parseMap(text);
			if (!parsed.ok) { say("error", tr("importInvalid", { name: file.name, error: parsed.error })); return; }
			if (await importExists(machine, dirs.value, name)) {
				const go = await showConfirmDialog(tr("overwrite.title"), tr("overwrite.prompt", { name: `${dirs.value.history}/${name}` }), "mdi-file-replace");
				if (!go) return;
			}
			await importMap(machine, dirs.value, name, text);
			delete loads[`${dirs.value.history}/${name}`];
			await list();
			say("success", tr("imported", { name }));
		});
	}

	async function exportFile(row: MapRow): Promise<void> {
		await run(async () => {
			saveBlob(row.file.name, new Blob([await readText(machine, row.file.path)], { type: "text/csv" }));
		});
	}

	async function planMacros(): Promise<Array<AutomationPlan> | undefined> {
		return run(() => readAutomation(machine, dirs.value, readTemps(store.model).bedHeater, firmware.value));
	}

	/** True when the file was written. */
	async function saveMacro(plan: AutomationPlan, text: string): Promise<boolean> {
		return (await run(async () => {
			try {
				const backup = await writeAutomation(machine, dirs.value, plan, text, new Date());
				say("success", backup ? tr("auto.savedBackup", { path: plan.path, backup }) : tr("auto.savedNew", { path: plan.path }));
				return true;
			} catch (e) {
				if (e instanceof MacroChangedError) throw new Error(tr("auto.changed", { path: plan.path }));
				throw e;
			}
		})) === true;
	}

	return reactive({
		firmware, planMacros, saveMacro,
		listing, rows, busy, progress, message, connected, dirs, activeFile,
		temps: computed(() => readTemps(store.model)),
		refresh, loadMany, cancel, save, edit, remove, importFile, exportFile,
	});
}

export type Library = ReturnType<typeof useLibrary>;
