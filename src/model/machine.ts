/**
 * All machine access. No G-code is ever sent: only file list / read / write, one request at a time.
 */
import { planAutomation, probesDirectly, type AutomationPlan } from "./automation";
import { HISTORY_FOLDER, INDEX_BACKUP_FILE, INDEX_FILE } from "./constants";
import { parseMap } from "./heightMap";
import { emptyEntry, mapHash, parseIndex, serialiseIndex, timestampStem, uniqueName, type Index, type IndexEntry, type ParsedIndex } from "./history";

export interface FileItem {
	name: string;
	isDirectory: boolean;
	size?: number | bigint;
	lastModified?: Date | null;
}

/** The slice of DWC's machine store that is used. */
export interface Machine {
	getFileList(directory: string): Promise<Array<FileItem>>;
	download(file: { filename: string; type: "text" }, showProgress?: boolean, showSuccess?: boolean, showError?: boolean): Promise<unknown>;
	upload(file: { filename: string; content: Blob }, showProgress?: boolean, showSuccess?: boolean, showError?: boolean): Promise<unknown>;
	delete(filename: string): Promise<unknown>;
	makeDirectory(directory: string): Promise<unknown>;
}

export interface Dirs { system: string; history: string }

export function dirsFor(systemDirectory: string | null | undefined): Dirs {
	const system = (systemDirectory || "0:/sys").replace(/\/+$/, "");
	return { system, history: `${system}/${HISTORY_FOLDER}` };
}

export interface LibraryFile {
	path: string;
	name: string;
	folder: "system" | "history";
	size: number;
	lastModified: Date | null;
}

export interface Listing {
	files: Array<LibraryFile>;
	index: ParsedIndex;
	/** One message per folder or file that could not be read. */
	errors: Array<string>;
}

export function isNotFound(e: unknown): boolean {
	return /NotFound/.test((e as { name?: string } | null)?.name ?? "");
}

const message = (e: unknown): string => (e as { message?: string } | null)?.message || String(e);

/** A missing folder is "nothing there yet". */
async function listDir(m: Machine, dir: string): Promise<Array<FileItem> | null> {
	try {
		return await m.getFileList(dir);
	} catch (e) {
		if (isNotFound(e)) return null;
		throw e;
	}
}

export async function readText(m: Machine, path: string): Promise<string> {
	return String(await m.download({ filename: path, type: "text" }, false, false, false));
}

async function write(m: Machine, path: string, text: string): Promise<void> {
	await m.upload({ filename: path, content: new Blob([text]) }, false, false, false);
}

const toFile = (dir: string, folder: LibraryFile["folder"], f: FileItem): LibraryFile => ({
	path: `${dir}/${f.name}`,
	name: f.name,
	folder,
	size: Number(f.size ?? 0),
	lastModified: f.lastModified ?? null,
});

export async function listLibrary(m: Machine, dirs: Dirs): Promise<Listing> {
	const listing: Listing = { files: [], index: { status: "ok", entries: {} }, errors: [] };
	try {
		for (const f of (await listDir(m, dirs.system)) ?? []) {
			if (!f.isDirectory && /^heightmap.*\.csv$/i.test(f.name)) listing.files.push(toFile(dirs.system, "system", f));
		}
	} catch (e) {
		listing.errors.push(`${dirs.system}: ${message(e)}`);
	}
	try {
		const items = (await listDir(m, dirs.history)) ?? [];
		for (const f of items) {
			if (!f.isDirectory && /\.csv$/i.test(f.name)) listing.files.push(toFile(dirs.history, "history", f));
		}
		if (items.some((f) => !f.isDirectory && f.name === INDEX_FILE)) {
			listing.index = parseIndex(await readText(m, `${dirs.history}/${INDEX_FILE}`));
		}
	} catch (e) {
		listing.errors.push(`${dirs.history}: ${message(e)}`);
	}
	return listing;
}

export async function ensureHistoryFolder(m: Machine, dirs: Dirs): Promise<Array<FileItem>> {
	const items = await listDir(m, dirs.history);
	if (items !== null) return items;
	await m.makeDirectory(dirs.history);
	return [];
}

export class NewerIndexError extends Error {
	constructor() {
		super("The index was written by a newer version of Mesh History; not overwriting it.");
		this.name = "NewerIndexError";
	}
}

/**
 * Re-reads the index, applies the change and writes it back. A corrupt index is copied to
 * index.json.bak first; one from a newer version is never touched.
 */
export async function updateIndex(m: Machine, dirs: Dirs, change: (entries: Index) => void): Promise<Index> {
	const items = await ensureHistoryFolder(m, dirs);
	let entries: Index = {};
	if (items.some((f) => f.name === INDEX_FILE)) {
		const text = await readText(m, `${dirs.history}/${INDEX_FILE}`);
		const parsed = parseIndex(text);
		if (parsed.status === "newer") throw new NewerIndexError();
		if (parsed.status === "corrupt") await write(m, `${dirs.history}/${INDEX_BACKUP_FILE}`, text);
		entries = parsed.entries;
	}
	change(entries);
	await write(m, `${dirs.history}/${INDEX_FILE}`, serialiseIndex(entries));
	return entries;
}

export type SaveResult =
	| { status: "saved"; name: string; indexError: string | null }
	| { status: "duplicate"; of: string };

export interface SaveRequest {
	source: string;
	meta: Omit<IndexEntry, "hash">;
	now: Date;
	allowDuplicate: boolean;
}

/** Copies a height map into the history folder. The content is uploaded unchanged. */
export async function saveToHistory(m: Machine, dirs: Dirs, req: SaveRequest): Promise<SaveResult> {
	const text = await readText(m, req.source);
	const parsed = parseMap(text);
	if (!parsed.ok) throw new Error(parsed.error);
	const items = await ensureHistoryFolder(m, dirs);
	const csvs = items.filter((f) => !f.isDirectory && /\.csv$/i.test(f.name));
	const hash = mapHash(text);

	if (!req.allowDuplicate) {
		let index: Index = {};
		if (items.some((f) => f.name === INDEX_FILE)) index = parseIndex(await readText(m, `${dirs.history}/${INDEX_FILE}`)).entries;
		const size = new Blob([text]).size;
		for (const f of csvs) {
			const known = index[f.name]?.hash;
			if (known === hash) return { status: "duplicate", of: f.name };
			// Files without a recorded hash are only downloaded when the size matches.
			if (!known && Number(f.size ?? -1) === size) {
				try {
					if (mapHash(await readText(m, `${dirs.history}/${f.name}`)) === hash) return { status: "duplicate", of: f.name };
				} catch { /* unreadable or vanished: not a proven duplicate */ }
			}
		}
	}

	const name = uniqueName(timestampStem(req.now), csvs.map((f) => f.name));
	await write(m, `${dirs.history}/${name}`, text);
	let indexError: string | null = null;
	try {
		await updateIndex(m, dirs, (entries) => { entries[name] = { ...emptyEntry(), ...req.meta, hash }; });
	} catch (e) {
		indexError = message(e);
	}
	return { status: "saved", name, indexError };
}

export async function importExists(m: Machine, dirs: Dirs, name: string): Promise<boolean> {
	return ((await listDir(m, dirs.history)) ?? []).some((f) => f.name.toLowerCase() === name.toLowerCase());
}

export async function importMap(m: Machine, dirs: Dirs, name: string, text: string): Promise<void> {
	const parsed = parseMap(text);
	if (!parsed.ok) throw new Error(parsed.error);
	await ensureHistoryFolder(m, dirs);
	await write(m, `${dirs.history}/${name}`, text);
	// A replaced file must not keep the old file's note and temperature.
	await updateIndex(m, dirs, (entries) => { entries[name] = { ...emptyEntry(), hash: mapHash(text) }; });
}

/**
 * Reads mesh.g and bed.g and plans the change for each. mesh.g is always offered; bed.g only when it probes by itself.
 * Missing means "not in the listing": a file that is there but cannot be read is an error, never treated as empty.
 */
export async function readAutomation(m: Machine, dirs: Dirs, bedHeater: number | null, firmware: string | null): Promise<Array<AutomationPlan>> {
	const items = await m.getFileList(dirs.system);
	const plans: Array<AutomationPlan> = [];
	for (const wanted of ["mesh.g", "bed.g"]) {
		const name = items.find((f) => !f.isDirectory && f.name.toLowerCase() === wanted)?.name;
		if (name === undefined && wanted !== "mesh.g") continue;
		const file = { name: name ?? wanted, path: `${dirs.system}/${name ?? wanted}` };
		const text = name === undefined ? null : await readText(m, file.path);
		if (wanted !== "mesh.g" && !probesDirectly(text ?? "")) continue;
		plans.push(planAutomation(file, text, bedHeater, firmware));
	}
	return plans;
}

export class MacroChangedError extends Error {
	constructor() {
		super("The file changed since it was read.");
		this.name = "MacroChangedError";
	}
}

/** Writes a previewed macro: re-checks the file, backs it up next to the original, writes, reads back. Returns the backup path. */
export async function writeAutomation(m: Machine, dirs: Dirs, plan: AutomationPlan, text: string, now: Date): Promise<string | null> {
	const items = await m.getFileList(dirs.system);
	const exists = items.some((f) => !f.isDirectory && f.name.toLowerCase() === plan.name.toLowerCase());
	if ((exists ? await readText(m, plan.path) : null) !== plan.before) throw new MacroChangedError();
	// The firmware does not create the folder the new lines save into.
	await ensureHistoryFolder(m, dirs);
	let backup: string | null = null;
	if (plan.before) {
		backup = `${plan.path}.mesh-history-${timestampStem(now)}.bak`;
		await write(m, backup, plan.before);
	}
	await write(m, plan.path, text);
	if (await readText(m, plan.path) !== text) throw new Error(`${plan.path} does not match what was sent. Backup: ${backup ?? "none"}`);
	return backup;
}

/** Only ever deletes inside the history folder. */
export async function deleteFromHistory(m: Machine, dirs: Dirs, name: string): Promise<void> {
	if (/[\\/]/.test(name) || !/\.csv$/i.test(name)) throw new Error(`Refusing to delete ${name}`);
	try {
		await m.delete(`${dirs.history}/${name}`);
	} catch (e) {
		if (!isNotFound(e)) throw e;
	}
	await updateIndex(m, dirs, (entries) => { delete entries[name]; });
}
