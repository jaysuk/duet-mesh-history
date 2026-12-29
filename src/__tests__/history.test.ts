import { describe, expect, it } from "vitest";

import { emptyEntry, mapHash, parseFileName, parseIndex, readTemps, safeImportName, serialiseIndex, timestampStem, uniqueName } from "../model/history";
import { buildRow, latestTwo } from "../model/library";
import { buildSnippet } from "../model/snippet";
import type { LibraryFile } from "../model/machine";

const file = (name: string, extra: Partial<LibraryFile> = {}): LibraryFile =>
	({ path: `0:/sys/MeshHistory/${name}`, name, folder: "history", size: 10, lastModified: null, ...extra });

describe("index", () => {
	it("round-trips", () => {
		const entries = { "a.csv": { ...emptyEntry(), bedTemp: 60, note: "hi" } };
		expect(parseIndex(serialiseIndex(entries))).toEqual({ status: "ok", entries: expect.objectContaining(entries) });
	});
	it.each(["", "{", "null", "[]", "{\"version\":1}", "{\"version\":1,\"entries\":[]}"])("flags %j as corrupt", (t) => {
		expect(parseIndex(t)).toEqual({ status: "corrupt", entries: {} });
	});
	it("sanitises entries and flags a newer version", () => {
		const p = parseIndex(JSON.stringify({ version: 9, entries: { "a.csv": { bedTemp: "x", note: 4 }, "b.csv": null } }));
		expect(p.status).toBe("newer");
		expect(Object.keys(p.entries)).toEqual(["a.csv"]);
		expect(p.entries["a.csv"]).toEqual(emptyEntry());
	});
});

describe("names", () => {
	it("builds sortable, FAT-safe unique names", () => {
		const stem = timestampStem(new Date(2026, 0, 2, 3, 4, 5));
		expect(stem).toBe("2026-01-02_03-04-05");
		expect(uniqueName(stem, [`${stem}.CSV`, `${stem}-2.csv`])).toBe(`${stem}-3.csv`);
	});
	it("parses the date and temperature back from snippet names", () => {
		expect(parseFileName("2026-01-02_03-04-05_bed60.25.csv")).toEqual({ stamp: "2026-01-02 03:04:05", bedTemp: 60.25 });
		expect(parseFileName("x_bed-3.00.csv").bedTemp).toBe(-3);
		expect(parseFileName("x_bed2000.00.csv").bedTemp).toBeNull();
		expect(parseFileName("x_bed-273.10.csv").bedTemp).toBeNull();
		expect(parseFileName("heightmap.csv")).toEqual({ stamp: null, bedTemp: null });
	});
	it("cleans imported names", () => {
		expect(safeImportName("C:\\tmp\\my map (1).CSV")).toBe("my_map_1_.csv");
		expect(safeImportName("../..")).toBe("imported.csv");
		expect(safeImportName(".hidden.csv")).toBe("hidden.csv");
	});
	it("hashes the heights but not the dated header", () => {
		expect(mapHash("h1\nbody\n1\n")).toBe(mapHash("h2 other date\r\nbody\r\n1"));
		expect(mapHash("h\nbody\n1")).not.toBe(mapHash("h\nbody\n2"));
	});
});

describe("readTemps", () => {
	const heaters = [{ current: 60.2, active: 65 }, { current: 210 }, { current: 35 }];
	it("uses the 3.7 mapping", () => {
		expect(readTemps({ heat: { heaters, bedHeaterMapping: [[0]], chamberHeaterMapping: [[2]] }, state: { currentTool: 1 } }))
			.toEqual({ bedHeater: 0, bedTemp: 60.2, bedTarget: 65, chamberTemp: 35, tool: 1 });
	});
	it("falls back to the older flat list", () => {
		expect(readTemps({ heat: { heaters, bedHeaterMapping: [], bedHeaters: [-1, 2] } }).bedHeater).toBe(2);
	});
	it("survives nulls and absent models", () => {
		const empty = { bedHeater: null, bedTemp: null, bedTarget: null, chamberTemp: null, tool: null };
		expect(readTemps(null)).toEqual(empty);
		expect(readTemps({ heat: { heaters: [null], bedHeaters: [0] }, state: { currentTool: -1 } })).toEqual(empty);
	});
});

describe("rows", () => {
	it("prefers the header date, then last modified, and says which", () => {
		const map = { headerDate: "2026-01-01 00:00", data: { axis0: "X", axis1: "Y", xs: [], ys: [], z: [], radius: -1 } };
		expect(buildRow(file("a.csv"), {}, { map, error: null }).dateSource).toBe("header");
		expect(buildRow(file("a.csv", { lastModified: new Date(2026, 1, 1) }), {}, undefined)).toMatchObject({ date: "2026-02-01 00:00", dateSource: "modified" });
		expect(buildRow(file("2026-01-02_03-04-05.csv"), {}, undefined).dateSource).toBe("filename");
		expect(buildRow(file("a.csv"), {}, undefined).dateSource).toBe("unknown");
	});
	it("ranks a user correction above the file name, and the file name above the save-time value", () => {
		const name = "2026-01-02_03-04-05_bed60.00.csv";
		expect(buildRow(file(name), {}, undefined)).toMatchObject({ bedTemp: 60, bedSource: "filename" });
		expect(buildRow(file(name), { [name]: { ...emptyEntry(), bedTemp: 25 } }, undefined).bedTemp).toBe(60);
		expect(buildRow(file(name), { [name]: { ...emptyEntry(), bedTemp: 70, tempSource: "user" } }, undefined)).toMatchObject({ bedTemp: 70, bedSource: "user" });
		expect(buildRow(file(name), { [name]: { ...emptyEntry(), tempSource: "user" } }, undefined).bedTemp).toBeNull();
		expect(buildRow(file("a.csv"), { "a.csv": { ...emptyEntry(), bedTemp: 25 } }, undefined).bedSource).toBe("save");
	});
	it("picks the latest two saved maps from the listing alone", () => {
		const files = [file("2026-01-01_00-00-00.csv"), file("2026-03-01_00-00-00.csv"), file("imported.csv", { lastModified: new Date(2026, 1, 1) }), file("heightmap.csv", { folder: "system" })];
		expect(latestTwo(files).map((f) => f.name)).toEqual(["2026-03-01_00-00-00.csv", "imported.csv"]);
	});
});

describe("snippet", () => {
	it("saves a FAT-safe, temperature-tagged copy without motion commands", () => {
		const s = buildSnippet(0);
		expect(s).toContain("G29 S3 P{\"MeshHistory/\" ^ var.mhName ^ \"_bed\" ^ heat.heaters[0].current ^ \".csv\"}");
		expect(s).toContain("if state.time != null");
		expect(s).not.toMatch(/G29 S0$|^\s*G(0|1|28|30|32)\b/m);
		for (const line of s.split("\n")) expect(line.length).toBeLessThan(200);
	});
	it("omits the temperature without a bed heater", () => {
		expect(buildSnippet(null)).not.toContain("heat.");
	});
});
