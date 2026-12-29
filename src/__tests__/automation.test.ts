import { parseDocument } from "dwc-gcode-core";
import { describe, expect, it } from "vitest";

import { FakeMachine } from "../../test/fakeMachine";
import { diffText, planAutomation, probesDirectly } from "../model/automation";
import { dirsFor, readAutomation, writeAutomation } from "../model/machine";
import { buildSnippet } from "../model/snippet";

const FILE = { name: "mesh.g", path: "0:/sys/mesh.g" };
const plan = (text: string | null, heater: number | null = 0, fw: string | null = "3.7.1") => planAutomation(FILE, text, heater, fw);
const dirs = dirsFor("0:/sys");
const now = new Date(2026, 11, 29, 14, 0, 0);

describe("planning", () => {
	it("creates a missing mesh.g that probes like plain G29", () => {
		const p = plan(null);
		expect(p.state).toBe("create");
		expect(p.after.split("\n")[1]).toMatch(/^G29 S0/);
		expect(p.after).toContain(buildSnippet(0));
		expect(parseDocument(p.after).lines.length).toBeGreaterThan(5);
	});
	it("adds straight after the last active probe and keeps everything else, line ends included", () => {
		const text = "M561\r\n;G29 S0\r\nG29 S0 K1 ; probe\r\nG1 Z10\r\nM98 P\"x.g\"";
		const p = plan(text);
		expect(p.state).toBe("add");
		const lines = p.after.split("\r\n");
		expect(lines[2]).toBe("G29 S0 K1 ; probe");
		expect(lines[3]).toContain("Mesh History");
		expect(p.after.replace(/\r\n/g, "")).not.toContain("\n");
		expect(p.after.replace(buildSnippet(0).trimEnd().replace(/\n/g, "\r\n") + "\r\n", "")).toBe(text);
	});
	it("handles a probe on the last line without a line end", () => {
		expect(plan("G29 S0").after).toBe(`G29 S0\n${buildSnippet(0).trimEnd()}`);
	});
	it("does nothing the second time, and replaces lines for another bed heater", () => {
		const once = plan("G29 S0\nG1 Z5\n").after;
		expect(plan(once).state).toBe("present");
		const p = plan(once, 2);
		expect(p.state).toBe("update");
		expect(p.after).toBe(plan("G29 S0\nG1 Z5\n", 2).after);
		expect(plan(p.after, 2).state).toBe("present");
	});
	it("recognises lines pasted from the first version, whose comment differs", () => {
		expect(plan(plan("G29 S0\n").after.replace("; Keep this straight", "; Put this in mesh.g")).state).toBe("present");
	});
	it("leaves a hand-made copy alone", () => {
		expect(plan("G29 S0\nG29 S3 P\"MeshHistory/a.csv\"\n").state).toBe("present");
	});
	it.each([
		["noProbe", "M98 P\"probe.g\"\n"], ["noProbe", "G29\n"], ["noProbe", ";G29 S0\n"],
		["nested", "while iterations < 3\n  G29 S0\n"],
		["result", "G29 S0\nif result != 0\n  abort\n"],
		["edited", "G29 S0\n; --- Mesh History: mine\nM118 S\"x\"\n"],
		["encoding", "; caf\ufffd\nG29 S0\n"],
	])("refuses: %s", (reason, text) => {
		expect(plan(text)).toMatchObject({ state: "blocked", reason, after: text });
	});
	it("only counts result in code, after the probe", () => {
		expect(plan("if result = 0\n  M118 S\"a\"\nG29 S0 ; result\n; result\n").state).toBe("add");
	});
	it("refuses on firmware without take and drop", () => {
		expect(plan("G29 S0\n", 0, "3.5.4")).toMatchObject({ state: "blocked", reason: "firmware" });
		expect(plan("G29 S0\n", 0, null).state).toBe("add");
	});
	it("finds macros that skip mesh.g", () => {
		expect(probesDirectly("G28\nG29 S0\n")).toBe(true);
		expect(probesDirectly("G28\nG29\n;G29 S0\nG29 S1\n")).toBe(false);
	});
});

describe("diff", () => {
	it("marks only the inserted lines", () => {
		const d = diffText("a\nb\nc", "a\nX\nb\nc");
		expect(d.map((l) => l.type[0] + l.text)).toEqual(["sa", "aX", "sb", "sc"]);
		expect(diffText("a\na", "a\na\na").filter((l) => l.type !== "same")).toHaveLength(1);
		expect(diffText("", "a").map((l) => l.type)).toEqual(["added"]);
	});
});

describe("files", () => {
	it("offers bed.g only when it probes by itself", async () => {
		const names = async (files: Record<string, string>) => (await readAutomation(new FakeMachine(files), dirs, 0, "3.7.1")).map((p) => `${p.path} ${p.state}`);
		expect(await names({})).toEqual(["0:/sys/mesh.g create"]);
		expect(await names({ "0:/sys/bed.g": "G30\nG29\n" })).toEqual(["0:/sys/mesh.g create"]);
		expect(await names({ "0:/sys/Mesh.g": "G29 S0\n", "0:/sys/bed.g": "G29 S0\n" })).toEqual(["0:/sys/Mesh.g add", "0:/sys/bed.g add"]);
	});
	it("does not treat an unreadable file as missing", async () => {
		const m = new FakeMachine({ "0:/sys/mesh.g": "G29 S0\n" });
		m.failRead.add("0:/sys/mesh.g");
		await expect(readAutomation(m, dirs, 0, "3.7.1")).rejects.toThrow("not found");
	});
	it("creates the folder, backs up, then writes", async () => {
		const m = new FakeMachine({ "0:/sys/mesh.g": "G29 S0\n" });
		const [p] = await readAutomation(m, dirs, 0, "3.7.1");
		const backup = await writeAutomation(m, dirs, p!, p!.after, now);
		expect(m.made).toEqual(["0:/sys/MeshHistory"]);
		expect(m.writes).toEqual([backup, "0:/sys/mesh.g"]);
		expect(m.files.get(backup!)).toBe("G29 S0\n");
		expect(m.files.get("0:/sys/mesh.g")).toBe(p!.after);
	});
	it("writes nothing when the file changed or appeared meanwhile", async () => {
		const m = new FakeMachine({});
		const [p] = await readAutomation(m, dirs, 0, "3.7.1");
		m.files.set("0:/sys/mesh.g", "G29 S0 ; mine\n");
		await expect(writeAutomation(m, dirs, p!, p!.after, now)).rejects.toThrow("changed since");
		expect(m.writes).toEqual([]);
	});
});
