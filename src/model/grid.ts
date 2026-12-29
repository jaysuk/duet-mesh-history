/** Grid geometry: matching, bilinear interpolation (never extrapolating) and point extraction. */
import type { Cell, MapData } from "./heightMap";
import type { Point } from "./plane";

/** Positions closer than this (mm) are the same point; the CSV only keeps two decimals. */
export const COORD_TOLERANCE = 0.05;

function sameList(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
	return a.length === b.length && a.every((v, i) => Math.abs(v - (b[i] as number)) <= COORD_TOLERANCE);
}

export function sameGrid(a: MapData, b: MapData): boolean {
	return sameList(a.xs, b.xs) && sameList(a.ys, b.ys);
}

export function sameAxes(a: MapData, b: MapData): boolean {
	return a.axis0 === b.axis0 && a.axis1 === b.axis1;
}

interface Bracket { i: number; t: number }

/** Lower index and fraction for v in an ascending list; null outside it. */
export function bracket(list: ReadonlyArray<number>, v: number): Bracket | null {
	const n = list.length;
	if (n === 0 || v < (list[0] as number) - COORD_TOLERANCE || v > (list[n - 1] as number) + COORD_TOLERANCE) return null;
	let lo = 0, hi = n - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if ((list[mid] as number) <= v) lo = mid; else hi = mid;
	}
	for (const i of [lo, hi]) {
		if (Math.abs((list[i] as number) - v) <= COORD_TOLERANCE) return { i, t: 0 };
	}
	return { i: lo, t: (v - (list[lo] as number)) / ((list[hi] as number) - (list[lo] as number)) };
}

/** Bilinear value at (x, y). `exact` is true when (x, y) is a probed node. */
export function sample(map: MapData, x: number, y: number): { value: number; exact: boolean } | null {
	const bx = bracket(map.xs, x), by = bracket(map.ys, y);
	if (bx === null || by === null) return null;
	const xPart: Array<[number, number]> = bx.t === 0 ? [[bx.i, 1]] : [[bx.i, 1 - bx.t], [bx.i + 1, bx.t]];
	const yPart: Array<[number, number]> = by.t === 0 ? [[by.i, 1]] : [[by.i, 1 - by.t], [by.i + 1, by.t]];
	let value = 0;
	for (const [iy, wy] of yPart) {
		for (const [ix, wx] of xPart) {
			const v: Cell | undefined = map.z[iy]?.[ix];
			if (v === null || v === undefined) return null;
			value += v * wx * wy;
		}
	}
	return { value, exact: bx.t === 0 && by.t === 0 };
}

export function inside(map: MapData, x: number, y: number): boolean {
	return bracket(map.xs, x) !== null && bracket(map.ys, y) !== null;
}

export function pointsOf(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>, z: ReadonlyArray<ReadonlyArray<Cell>>): Array<Point> {
	const out: Array<Point> = [];
	for (let iy = 0; iy < ys.length; iy++) {
		for (let ix = 0; ix < xs.length; ix++) {
			const v = z[iy]?.[ix];
			if (v !== null && v !== undefined) out.push({ x: xs[ix] as number, y: ys[iy] as number, z: v });
		}
	}
	return out;
}

/** Typical cell area, used to pick the coarsest grid as the comparison grid. */
export function cellArea(map: MapData): number {
	const step = (l: ReadonlyArray<number>): number => (l.length > 1 ? ((l[l.length - 1] as number) - (l[0] as number)) / (l.length - 1) : 1);
	return step(map.xs) * step(map.ys);
}

export function extent(values: ReadonlyArray<number>): number {
	let lo = Infinity, hi = -Infinity;
	for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
	return values.length === 0 ? 0 : hi - lo;
}
