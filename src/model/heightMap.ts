/**
 * Turns a height map CSV into a normalised grid. The CSV itself is parsed by dwc-gcode-core (which
 * mirrors RRF's own loader); the core does not expose the header comment, so the date is read here.
 */
import { parseHeightMap } from "dwc-gcode-core/files/heightmap";

export type Cell = number | null;

export interface MapData {
	axis0: string;
	axis1: string;
	/** Point coordinates, ascending. xs belongs to axis0, ys to axis1. */
	xs: Array<number>;
	ys: Array<number>;
	/** z[iy][ix]; null = not probed. iy 0 is the lowest axis1 coordinate. */
	z: Array<Array<Cell>>;
	radius: number;
}

export interface LoadedMap {
	data: MapData;
	/** "YYYY-MM-DD HH:MM" from the header comment, or null. */
	headerDate: string | null;
}

export type ParseResult = { ok: true; map: LoadedMap } | { ok: false; error: string };

const HEADER_DATE = /generated at (\d{4}-\d{2}-\d{2} \d{2}:\d{2})/;

export function headerDateOf(text: string): string | null {
	const first = text.split(/\r\n|\r|\n/, 1)[0] ?? "";
	return HEADER_DATE.exec(first)?.[1] ?? null;
}

/** RRF places point i at min + i * spacing (Grid.h, GetCoordinate). */
function coords(min: number, spacing: number, num: number): Array<number> {
	return Array.from({ length: num }, (_, i) => min + i * spacing);
}

export function parseMap(text: string): ParseResult {
	const clean = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
	const { map, errors } = parseHeightMap(clean);
	if (map === null) {
		const e = errors[0];
		return { ok: false, error: e ? `${e.message} (line ${e.line})` : "unreadable file" };
	}
	const g = map.grid;
	if (!(g.num0 > 0) || !(g.num1 > 0) || g.num0 * g.num1 > 100000) {
		return { ok: false, error: `unusable grid size ${g.num0} x ${g.num1}` };
	}
	let xs = coords(g.min0, g.spacing0, g.num0);
	let ys = coords(g.min1, g.spacing1, g.num1);
	let z: Array<Array<Cell>> = map.rows.map((r) => r.map((v) => (v !== null && Number.isFinite(v) ? v : null)));
	// Normalise to ascending coordinates so every consumer can rely on it.
	if (g.spacing0 < 0) {
		xs = xs.reverse();
		z = z.map((r) => r.slice().reverse());
	}
	if (g.spacing1 < 0) {
		ys = ys.reverse();
		z = z.slice().reverse();
	}
	return { ok: true, map: { headerDate: headerDateOf(clean), data: { axis0: g.axis0, axis1: g.axis1, xs, ys, z, radius: g.radius } } };
}

export interface Stats {
	count: number;
	total: number;
	mean: number;
	/** Standard deviation about the mean (what RRF calls "deviation"). */
	deviation: number;
	min: number;
	max: number;
}

export function statsOf(z: ReadonlyArray<ReadonlyArray<Cell>>): Stats | null {
	let count = 0, total = 0, sum = 0, min = Infinity, max = -Infinity;
	for (const row of z) {
		for (const v of row) {
			total++;
			if (v === null) continue;
			count++;
			sum += v;
			if (v < min) min = v;
			if (v > max) max = v;
		}
	}
	if (count === 0) return null;
	const mean = sum / count;
	let sq = 0;
	for (const row of z) {
		for (const v of row) {
			if (v !== null) sq += (v - mean) * (v - mean);
		}
	}
	return { count, total, mean, deviation: Math.sqrt(sq / count), min, max };
}
