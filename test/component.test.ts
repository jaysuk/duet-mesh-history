import { flushPromises } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { dwc, mountInDwc, resetDwc, sentCodes, setConnected } from "dwc-plugin-test-kit";

import { csv, map } from "../src/__tests__/helpers";
import GcodeEditor from "../src/components/GcodeEditor.vue";
import MeshHistoryWidget from "../src/components/MeshHistoryWidget.vue";
import en from "../src/i18n/en.json";
import MeshHistory from "../src/MeshHistory.vue";
import { FakeMachine } from "./fakeMachine";

const state = vi.hoisted(() => ({ machine: null as unknown, confirm: true, prompts: [] as Array<string> }));

vi.mock("@/stores/machine", async () => {
	const { dwc: d } = await import("dwc-plugin-test-kit");
	return {
		useMachineStore: () => {
			const m = state.machine as FakeMachine;
			return {
				get model() { return d.model; },
				get isConnected() { return d.connected; },
				getFileList: m.getFileList, download: m.download, upload: m.upload, delete: m.delete, makeDirectory: m.makeDirectory,
				sendCode: async (code: string) => { d.sentCodes.push(code); return ""; },
			};
		},
	};
});
vi.mock("@/composables/useConfirmDialog", () => ({
	showConfirmDialog: async (_title: string, prompt: string) => { state.prompts.push(prompt); return state.confirm; },
}));

// Tests resolve keys through the kit's i18n instance, so register the plugin's messages there.
vi.mock("../src/tr", () => ({
	tr: (key: string, named: Record<string, unknown> = {}) => {
		const value = key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
		return typeof value === "string" ? value.replace(/\{(\w+)\}/g, (_m, n: string) => String(named[n])) : key;
	},
}));

const H = "0:/sys/MeshHistory";
const older = csv(map(), "2026-11-01 08:00");
const newer = csv(map({ f: (_x, y) => 0.0006 * (y - 100) }), "2026-12-01 08:00");
const files = () => ({
	"0:/sys/heightmap.csv": newer,
	[`${H}/2026-11-01_08-00-00_bed25.00.csv`]: older,
	[`${H}/2026-12-01_08-00-00_bed60.00.csv`]: newer,
});
let machine: FakeMachine;

function use(f: Record<string, string>): void {
	machine = new FakeMachine(f);
	state.machine = machine;
}

beforeEach(() => {
	resetDwc();
	state.confirm = true;
	state.prompts = [];
	use(files());
	dwc.model = {
		directories: { system: "0:/sys/" },
		move: { compensation: { file: "0:/sys/heightmap.csv" } },
		heat: { heaters: [{ current: 23.4, active: 0 }], bedHeaterMapping: [[0]] },
		state: { currentTool: 0 },
	};
});

const touched = (): number => machine.lists.length + machine.reads.length + machine.writes.length + machine.deletes.length;
type W = ReturnType<typeof mountInDwc>;
const click = async (w: W, test: string, index = 0): Promise<void> => {
	await w.findAll(`[data-test="${test}"]`)[index]!.trigger("click");
	await flushPromises();
};
const tab = async (w: W, label: string): Promise<void> => {
	await w.findAll(".v-tab").find((t) => t.text().includes(label))!.trigger("click");
	await flushPromises();
};

describe("page", () => {
	it("touches nothing on opening", async () => {
		const w = mountInDwc(MeshHistory);
		await flushPromises();
		expect(w.text()).toContain("Nothing is read until you do");
		expect(touched()).toBe(0);
		expect(sentCodes()).toEqual([]);
	});
	it("shows the disconnected state and disables reading", () => {
		setConnected(false);
		const w = mountInDwc(MeshHistory);
		expect(w.text()).toContain("Not connected");
		expect(w.find('[data-test="refresh"]').attributes("disabled")).toBeDefined();
	});
	it("shows an empty library", async () => {
		use({});
		const w = mountInDwc(MeshHistory);
		await click(w, "refresh");
		expect(w.text()).toContain("No height maps found");
	});
	it("lists maps and shows a load error on the file that failed", async () => {
		machine.failRead.add("0:/sys/heightmap.csv");
		const w = mountInDwc(MeshHistory);
		await click(w, "refresh");
		expect(machine.reads).toEqual([]);
		expect(w.text()).toContain("from the file name, recorded by the macro");
		await click(w, "load-all");
		expect(w.text()).toContain("File 0:/sys/heightmap.csv not found");
		expect(w.text()).toContain("1 file(s) could not be loaded");
		expect(w.text()).toContain("25 of 25 points");
		expect(machine.maxInFlight).toBe(1);
		expect(machine.writes).toEqual([]);
	});
	it("saves the current map after the dialog, writing only in the history folder", async () => {
		use({ "0:/sys/heightmap.csv": newer });
		const w = mountInDwc(MeshHistory, { global: { stubs: { VDialog: { props: ["modelValue"], template: "<div v-if='modelValue'><slot /></div>" } } } });
		await click(w, "refresh");
		await click(w, "save-current");
		expect(machine.writes).toEqual([]);
		expect(w.text()).toContain("bed temperature right now");
		await click(w, "meta-ok");
		expect(machine.writes.length).toBe(2);
		expect(machine.writes.every((p) => p.startsWith(`${H}/`))).toBe(true);
		expect(w.text()).toContain("at save time, not probing time");
		expect(sentCodes()).toEqual([]);
	});
	it("asks before deleting and honours a refusal", async () => {
		const w = mountInDwc(MeshHistory);
		await click(w, "refresh");
		state.confirm = false;
		await click(w, "delete");
		expect(machine.deletes).toEqual([]);
		expect(state.prompts[0]).toContain(`${H}/2026-12-01_08-00-00_bed60.00.csv`);
		state.confirm = true;
		await click(w, "delete");
		expect(machine.deletes).toEqual([`${H}/2026-12-01_08-00-00_bed60.00.csv`]);
	});
	it("compares two maps and exports without writing to the machine", async () => {
		const w = mountInDwc(MeshHistory);
		await click(w, "refresh");
		await tab(w, "Compare");
		const selects = w.findAllComponents({ name: "VSelect" });
		selects[0]!.vm.$emit("update:modelValue", `${H}/2026-11-01_08-00-00_bed25.00.csv`);
		selects[1]!.vm.$emit("update:modelValue", `${H}/2026-12-01_08-00-00_bed60.00.csv`);
		await flushPromises();
		await click(w, "compare");
		const out = w.find('[data-test="result"]');
		expect(out.text()).toContain("Mostly tilt");
		expect(out.text()).toContain("Tilt: 0.120 mm across Y");
		expect(out.findAll("svg").length).toBeGreaterThanOrEqual(3);
		const anchor = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
		await click(w, "csv");
		await click(w, "md");
		await click(w, "png");
		expect(anchor.mock.calls.length).toBeGreaterThanOrEqual(2);
		anchor.mockRestore();
		expect(machine.writes).toEqual([]);
		expect(sentCodes()).toEqual([]);
	});
	it("runs repeatability over three maps and shows the trend", async () => {
		const w = mountInDwc(MeshHistory);
		await click(w, "refresh");
		await tab(w, "Repeatability");
		w.findAllComponents({ name: "VSelect" }).find((s) => s.props("multiple"))!.vm.$emit("update:modelValue",
			[`${H}/2026-11-01_08-00-00_bed25.00.csv`, `${H}/2026-12-01_08-00-00_bed60.00.csv`, "0:/sys/heightmap.csv"]);
		await flushPromises();
		await click(w, "repeat");
		expect(w.find('[data-test="repeat-result"]').text()).toContain("3 maps, 25 common points");
		await tab(w, "Trend");
		await click(w, "trend-load");
		expect(w.find("svg.mh-chart").findAll("circle")).toHaveLength(2);
	});
	it("shows the snippet for the detected bed heater", async () => {
		const w = mountInDwc(MeshHistory);
		await tab(w, "Automation");
		expect(w.find('[data-test="snippet"]').text()).toContain("heat.heaters[0].current");
		expect(touched()).toBe(0);
	});
	const stubs = { global: { stubs: { VDialog: { props: ["modelValue"], template: "<div v-if='modelValue'><slot /></div>" } } } };
	it("previews the change to mesh.g and writes it only on Save", async () => {
		use({ "0:/sys/mesh.g": "M561\nG29 S0\nG1 Z10\n" });
		const w = mountInDwc(MeshHistory, stubs);
		await tab(w, "Automation");
		await click(w, "check-macros");
		expect(w.findAll('[data-test="macro"]')).toHaveLength(1);
		await click(w, "review");
		expect(w.findAll(".mh-added").length).toBe(6);
		expect(w.findAll(".mh-removed")).toHaveLength(0);
		await click(w, "macro-cancel");
		expect(machine.writes).toEqual([]);
		await click(w, "review");
		await click(w, "macro-save");
		expect(machine.writes).toHaveLength(2);
		expect(machine.files.get("0:/sys/mesh.g")).toContain("G29 S0\n; --- Mesh History");
		expect(w.find('[data-test="macro-dialog"]').exists()).toBe(false);
		expect(w.text()).toContain("already there");
		expect(w.text()).toContain("The old version is 0:/sys/mesh.g.mesh-history-");
		expect(sentCodes()).toEqual([]);
	});
	it("opens the editor for a macro it must not change itself, and saves what was typed with the file's line ends", async () => {
		use({ "0:/sys/mesh.g": "if true\r\n\tG29 S0\r\n" });
		const w = mountInDwc(MeshHistory, stubs);
		await tab(w, "Automation");
		await click(w, "check-macros");
		await click(w, "review");
		expect(w.text()).toContain("inside an if or a loop");
		expect(w.find('[data-test="macro-save"]').attributes("disabled")).toBeDefined();
		const editor = w.findComponent(GcodeEditor);
		const view = (editor.vm as unknown as { instance: { view: { dispatch(t: unknown): void } } }).instance.view;
		view.dispatch({ changes: { from: 0, insert: "; hi\n" } });
		await flushPromises();
		await click(w, "macro-save");
		expect(machine.files.get("0:/sys/mesh.g")).toBe("; hi\r\nif true\r\n\tG29 S0\r\n");
	});
	it("keeps the dialog open with the reason when the file changed meanwhile", async () => {
		use({ "0:/sys/mesh.g": "G29 S0\n" });
		const w = mountInDwc(MeshHistory, stubs);
		await tab(w, "Automation");
		await click(w, "check-macros");
		await click(w, "review");
		machine.files.set("0:/sys/mesh.g", "G29 S0 ; new\n");
		await click(w, "macro-save");
		expect(w.find('[data-test="macro-dialog"]').text()).toContain("nothing was written");
		expect(machine.writes).toEqual([]);
	});
});

describe("widget", () => {
	it("does nothing until pressed, then summarises the latest two", async () => {
		const w = mountInDwc(MeshHistoryWidget);
		await flushPromises();
		expect(touched()).toBe(0);
		await click(w, "widget-compare");
		expect(w.find('[data-test="widget-result"]').text()).toContain("Tilt: 0.120 mm across Y");
		expect(machine.writes).toEqual([]);
		expect(sentCodes()).toEqual([]);
	});
	it("says when there are not enough maps, and handles disconnection", async () => {
		use({});
		const w = mountInDwc(MeshHistoryWidget);
		await click(w, "widget-compare");
		expect(w.text()).toContain("Save at least two maps");
		setConnected(false);
		await flushPromises();
		expect(w.text()).toContain("Not connected");
	});
});
