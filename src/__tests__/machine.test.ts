import { describe, expect, it } from "vitest";

import { emptyEntry, parseIndex } from "../model/history";
import { deleteFromHistory, dirsFor, importMap, listLibrary, saveToHistory, updateIndex } from "../model/machine";
import { FakeMachine } from "../../test/fakeMachine";
import { csv, map } from "./helpers";

const dirs = dirsFor("0:/sys/");
const H = "0:/sys/MeshHistory";
const meta = { bedTemp: 60, bedTarget: 60, chamberTemp: null, tempSource: "save" as const, tool: 0, note: "n" };
const save = (m: FakeMachine, allowDuplicate = false) =>
	saveToHistory(m, dirs, { source: "0:/sys/heightmap.csv", meta, now: new Date(2026, 0, 1, 12, 0, 0), allowDuplicate });
const active = csv(map({ f: (x) => x / 1000 }));

describe("listLibrary", () => {
	it("treats a missing history folder as empty", async () => {
		const m = new FakeMachine({ "0:/sys/heightmap.csv": active, "0:/sys/config.g": "x", "0:/sys/heightmap_pei.csv": active });
		const l = await listLibrary(m, dirs);
		expect(l.errors).toEqual([]);
		expect(l.files.map((f) => f.name).sort()).toEqual(["heightmap.csv", "heightmap_pei.csv"]);
	});
	it("keeps orphan files and survives a corrupt index", async () => {
		const m = new FakeMachine({ [`${H}/a.csv`]: active, [`${H}/index.json`]: "{broken" });
		const l = await listLibrary(m, dirs);
		expect(l.index.status).toBe("corrupt");
		expect(l.files.map((f) => f.name)).toEqual(["a.csv"]);
	});
	it("reports one failing folder and continues", async () => {
		const m = new FakeMachine({ [`${H}/a.csv`]: active });
		m.failList.add("0:/sys");
		const l = await listLibrary(m, dirs);
		expect(l.errors).toHaveLength(1);
		expect(l.files).toHaveLength(1);
	});
});

describe("saveToHistory", () => {
	it("creates the folder, copies the bytes unchanged and records metadata", async () => {
		const m = new FakeMachine({ "0:/sys/heightmap.csv": active });
		const r = await save(m);
		expect(r).toEqual({ status: "saved", name: "2026-01-01_12-00-00.csv", indexError: null });
		expect(m.made).toEqual([H]);
		expect(m.files.get(`${H}/2026-01-01_12-00-00.csv`)).toBe(active);
		expect(parseIndex(m.files.get(`${H}/index.json`)!).entries["2026-01-01_12-00-00.csv"]).toMatchObject({ bedTemp: 60, note: "n" });
	});
	it("detects an identical map by hash, and by content for orphans", async () => {
		const m = new FakeMachine({ "0:/sys/heightmap.csv": active });
		await save(m);
		expect(await save(m)).toEqual({ status: "duplicate", of: "2026-01-01_12-00-00.csv" });
		const orphan = new FakeMachine({ "0:/sys/heightmap.csv": active, [`${H}/copy.csv`]: active.replace("10:00", "11:30") });
		expect(await save(orphan)).toEqual({ status: "duplicate", of: "copy.csv" });
		expect((await save(orphan, true)).status).toBe("saved");
	});
	it("refuses a corrupt source without writing anything", async () => {
		const m = new FakeMachine({ "0:/sys/heightmap.csv": "junk" });
		await expect(save(m)).rejects.toThrow(/header/);
		expect(m.writes).toEqual([]);
	});
	it("fails cleanly when the source has vanished", async () => {
		await expect(save(new FakeMachine({}))).rejects.toThrow(/not found/i);
	});
});

describe("index updates", () => {
	it("backs up a corrupt index before replacing it", async () => {
		const m = new FakeMachine({ [`${H}/index.json`]: "{broken" });
		await updateIndex(m, dirs, (e) => { e["a.csv"] = emptyEntry(); });
		expect(m.files.get(`${H}/index.json.bak`)).toBe("{broken");
		expect(parseIndex(m.files.get(`${H}/index.json`)!).status).toBe("ok");
	});
	it("never overwrites a newer index", async () => {
		const newer = JSON.stringify({ version: 2, entries: {} });
		const m = new FakeMachine({ [`${H}/index.json`]: newer, "0:/sys/heightmap.csv": active });
		await expect(updateIndex(m, dirs, () => {})).rejects.toThrow(/newer/);
		const r = await save(m);
		expect(r.status === "saved" && r.indexError).toMatch(/newer/);
		expect(m.files.get(`${H}/index.json`)).toBe(newer);
	});
	it("deletes only inside the history folder", async () => {
		const m = new FakeMachine({ [`${H}/a.csv`]: active, [`${H}/index.json`]: JSON.stringify({ version: 1, entries: { "a.csv": {} } }) });
		await expect(deleteFromHistory(m, dirs, "../heightmap.csv")).rejects.toThrow(/Refusing/);
		await expect(deleteFromHistory(m, dirs, "index.json")).rejects.toThrow(/Refusing/);
		await deleteFromHistory(m, dirs, "a.csv");
		expect(m.files.has(`${H}/a.csv`)).toBe(false);
		expect(parseIndex(m.files.get(`${H}/index.json`)!).entries["a.csv"]).toBeUndefined();
	});
	it("import validates and resets the entry", async () => {
		const m = new FakeMachine({ [`${H}/index.json`]: JSON.stringify({ version: 1, entries: { "a.csv": { note: "old" } } }) });
		await expect(importMap(m, dirs, "a.csv", "nope")).rejects.toThrow();
		await importMap(m, dirs, "a.csv", active);
		expect(parseIndex(m.files.get(`${H}/index.json`)!).entries["a.csv"]?.note).toBe("");
	});
	it("runs requests one at a time", async () => {
		const m = new FakeMachine({ "0:/sys/heightmap.csv": active, [`${H}/x.csv`]: active.replace("0.200", "0.300") });
		await save(m);
		await listLibrary(m, dirs);
		expect(m.maxInFlight).toBe(1);
	});
});
