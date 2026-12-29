/** File naming, the versioned metadata index, duplicate hashing and temperature readings. */

export const INDEX_VERSION = 1;

/** Where a stored temperature came from. */
export type TempSource = "save" | "user";

export interface IndexEntry {
	/** Bed temperature (°C) or null if unknown / cleared by the user. */
	bedTemp: number | null;
	bedTarget: number | null;
	chamberTemp: number | null;
	tempSource: TempSource;
	tool: number | null;
	note: string;
	hash: string | null;
}

export type Index = Record<string, IndexEntry>;

export interface ParsedIndex {
	/** "newer" = written by a later plugin version: read what we can, never overwrite. */
	status: "ok" | "corrupt" | "newer";
	entries: Index;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseIndex(text: string): ParsedIndex {
	let raw: unknown;
	try { raw = JSON.parse(text); } catch { return { status: "corrupt", entries: {} }; }
	const doc = raw as { version?: unknown; entries?: unknown } | null;
	if (!doc || typeof doc !== "object" || typeof doc.version !== "number" || !doc.entries || typeof doc.entries !== "object" || Array.isArray(doc.entries)) {
		return { status: "corrupt", entries: {} };
	}
	const entries: Index = Object.create(null) as Index;
	for (const [name, value] of Object.entries(doc.entries as Record<string, unknown>)) {
		if (!value || typeof value !== "object") continue;
		const e = value as Record<string, unknown>;
		entries[name] = {
			bedTemp: num(e.bedTemp),
			bedTarget: num(e.bedTarget),
			chamberTemp: num(e.chamberTemp),
			tempSource: e.tempSource === "user" ? "user" : "save",
			tool: num(e.tool),
			note: typeof e.note === "string" ? e.note : "",
			hash: typeof e.hash === "string" ? e.hash : null,
		};
	}
	return { status: doc.version > INDEX_VERSION ? "newer" : "ok", entries };
}

export function serialiseIndex(entries: Index): string {
	return JSON.stringify({ version: INDEX_VERSION, entries }, null, "\t");
}

export function emptyEntry(): IndexEntry {
	return { bedTemp: null, bedTarget: null, chamberTemp: null, tempSource: "save", tool: null, note: "", hash: null };
}

const pad = (n: number): string => String(n).padStart(2, "0");

export function timestampStem(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
}

/** Adds -2, -3... before .csv until the name is free (FAT names are case-insensitive). */
export function uniqueName(stem: string, taken: Iterable<string>): string {
	const used = new Set([...taken].map((n) => n.toLowerCase()));
	let name = `${stem}.csv`;
	for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem}-${i}.csv`;
	return name;
}

/** Reads the date and bed temperature encoded in names written by the plugin or the macro snippet. */
export function parseFileName(name: string): { stamp: string | null; bedTemp: number | null } {
	const stamp = /^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})/.exec(name);
	const bed = /_bed(-?\d+(?:\.\d+)?)(?:-\d+)?\.csv$/i.exec(name);
	const t = bed ? Number(bed[1]) : null;
	return {
		stamp: stamp ? `${stamp[1]} ${stamp[2]}:${stamp[3]}:${stamp[4]}` : null,
		// Sensor fault readings (e.g. 2000 or -273) are not temperatures.
		bedTemp: t !== null && t > -50 && t < 500 ? t : null,
	};
}

/** A safe .csv file name from whatever the browser gave us. */
export function safeImportName(name: string): string {
	const base = name.split(/[\\/]/).pop() ?? "";
	const stem = base.replace(/\.csv$/i, "").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^[._]+/, "").slice(0, 60);
	return `${stem || "imported"}.csv`;
}

/** FNV-1a of everything after the header line, so two saves of one mesh match despite their dates. */
export function mapHash(text: string): string {
	const body = text.split(/\r\n|\r|\n/).slice(1).join("\n").trimEnd();
	let h = 0x811c9dc5;
	for (let i = 0; i < body.length; i++) {
		h ^= body.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return `${(h >>> 0).toString(16)}-${body.length}`;
}

export interface Temps {
	bedHeater: number | null;
	bedTemp: number | null;
	bedTarget: number | null;
	chamberTemp: number | null;
	tool: number | null;
}

type HeatModel = {
	heaters?: Array<{ current?: number; active?: number } | null>;
	bedHeaterMapping?: Array<Array<number>>;
	bedHeaters?: Array<number>;
	chamberHeaterMapping?: Array<Array<number>>;
	chamberHeaters?: Array<number>;
};

/** First configured heater of a mapping (RRF 3.7), else of the older flat list. */
function firstHeater(mapping?: Array<Array<number>>, flat?: Array<number>): number | null {
	const fromMapping = mapping?.flat().find((h) => h >= 0);
	const h = fromMapping ?? flat?.find((v) => v >= 0);
	return h ?? null;
}

export function readTemps(model: unknown): Temps {
	const m = model as { heat?: HeatModel; state?: { currentTool?: number } } | null | undefined;
	const heat = m?.heat;
	const bed = firstHeater(heat?.bedHeaterMapping, heat?.bedHeaters);
	const chamber = firstHeater(heat?.chamberHeaterMapping, heat?.chamberHeaters);
	const bedHeater = bed === null ? null : heat?.heaters?.[bed] ?? null;
	const chamberHeater = chamber === null ? null : heat?.heaters?.[chamber] ?? null;
	const tool = m?.state?.currentTool;
	return {
		bedHeater: bedHeater ? bed : null,
		bedTemp: num(bedHeater?.current),
		bedTarget: num(bedHeater?.active),
		chamberTemp: num(chamberHeater?.current),
		tool: typeof tool === "number" && tool >= 0 ? tool : null,
	};
}
