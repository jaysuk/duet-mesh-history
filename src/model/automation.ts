/**
 * Plans adding the automation lines to a macro. Pure: machine.ts reads and writes the files.
 *
 * Which file (RepRapFirmware 3.7.1, GCodes2.cpp case 29): G29 without S runs mesh.g, or probes like G29 S0 when
 * there is no mesh.g. G29 S0 never runs mesh.g, so a bed.g that contains it needs the lines itself.
 */
import { compareFirmwareVersions } from "dwc-gcode-core";
import { detectEol, findDirectives, parseLines } from "dwc-gcode-core/edit";

import { buildSnippet, SNIPPET_MARKER, SNIPPET_MIN_RRF } from "./snippet";

export type PlanState = "create" | "add" | "update" | "present" | "blocked";
export type BlockReason = "firmware" | "noProbe" | "nested" | "result" | "edited" | "encoding";

export interface AutomationPlan {
	name: string;
	path: string;
	state: PlanState;
	reason?: BlockReason;
	/** File content the plan is based on; null when the file does not exist. */
	before: string | null;
	after: string;
}

export interface DiffLine { type: "same" | "added" | "removed"; text: string }

const split = (text: string): Array<string> => text.split(/\r\n|\n/);
const indentOf = (raw: string): number => (/^\s*/.exec(raw) as RegExpExecArray)[0].length;
const codeOf = (raw: string): string => raw.replace(/;.*$/, "").trim();

/** Lines the marker's block covers, or null when it no longer has the shape the plugin wrote. */
function blockEnd(lines: ReadonlyArray<string>, start: number): number | null {
	let i = start + 1;
	while (i < lines.length && (lines[i] as string).trim().startsWith(";")) i++;
	const head = lines[i];
	if (head === undefined || !/^if state\.time != null$/.test(head.trim())) return null;
	i++;
	while (i < lines.length && (lines[i] as string).trim() !== "" && indentOf(lines[i] as string) > indentOf(head)) i++;
	return i;
}

const sameCode = (a: ReadonlyArray<string>, b: ReadonlyArray<string>): boolean => {
	const code = (l: ReadonlyArray<string>): string => l.map(codeOf).filter(Boolean).join("\n");
	return code(a) === code(b);
};

/** True when bed.g or another macro probes by itself instead of going through mesh.g. */
export function probesDirectly(text: string): boolean {
	return findDirectives(parseLines(text), "G29", { S: "0" }).some((m) => !m.line.disabled);
}

export function planAutomation(
	file: { name: string; path: string }, before: string | null, bedHeater: number | null, firmware: string | null,
): AutomationPlan {
	const snippet = split(buildSnippet(bedHeater).trimEnd());
	const plan = (state: PlanState, after: string, reason?: BlockReason): AutomationPlan => ({ ...file, state, before, after, ...(reason ? { reason } : {}) });
	const blocked = (reason: BlockReason): AutomationPlan => plan("blocked", before ?? "", reason);

	// Older firmware stops the macro at take()/drop().
	if (firmware !== null && compareFirmwareVersions(firmware, SNIPPET_MIN_RRF) < 0) return blocked("firmware");
	if (before === null || before.trim() === "") {
		return plan("create", ["; mesh.g - called by G29", "G29 S0 ; probe the bed and save heightmap.csv", ...snippet, ""].join("\n"));
	}
	// The browser replaced bytes that are not UTF-8, so writing the text back would damage the file.
	if (before.includes("\ufffd")) return blocked("encoding");

	const eol = detectEol(before);
	const raw = split(before);
	const marker = raw.findIndex((l) => l.trim().startsWith(SNIPPET_MARKER));
	if (marker >= 0) {
		const end = blockEnd(raw, marker);
		if (end === null || indentOf(raw[marker] as string) > 0) return blocked("edited");
		if (sameCode(raw.slice(marker, end), snippet)) return plan("present", before);
		return plan("update", [...raw.slice(0, marker), ...snippet, ...raw.slice(end)].join(eol));
	}
	if (raw.some((l) => /^G29\b.*MeshHistory\//i.test(codeOf(l)))) return plan("present", before);

	const probe = findDirectives(parseLines(before), "G29", { S: "0" }).filter((m) => !m.line.disabled).at(-1);
	if (!probe) return blocked("noProbe");
	// Inside if/while the lines would need the same nesting, and may run more than once.
	if (indentOf(raw[probe.index] as string) > 0) return blocked("nested");
	// G29 S3 sets `result`, so a later check of the probing result would look at the copy instead.
	if (raw.slice(probe.index + 1).some((l) => /\bresult\b/.test(codeOf(l)))) return blocked("result");
	return plan("add", [...raw.slice(0, probe.index + 1), ...snippet, ...raw.slice(probe.index + 1)].join(eol));
}

/** One changed region: what is left after the common start and end. `diffLines` in the core compares by position. */
export function diffText(before: string, after: string): Array<DiffLine> {
	const a = before === "" ? [] : split(before);
	const b = after === "" ? [] : split(after);
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let end = 0;
	while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
	const line = (type: DiffLine["type"]) => (text: string): DiffLine => ({ type, text });
	return [
		...a.slice(0, start).map(line("same")),
		...a.slice(start, a.length - end).map(line("removed")),
		...b.slice(start, b.length - end).map(line("added")),
		...a.slice(a.length - end).map(line("same")),
	];
}
