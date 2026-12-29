/** Difference map (B minus A) and repeatability over several maps. Pure maths. */
import { cellArea, extent, inside, pointsOf, sameAxes, sameGrid, sample } from "./grid";
import { statsOf, type Cell, type MapData, type Stats } from "./heightMap";
import { fitPlane, type Plane, type Point } from "./plane";

export interface RemoveOptions {
	/** Subtract the mean (a probe trigger height or Z datum shift). */
	removeOffset: boolean;
	/** Subtract the best-fit slopes (tilt); the mean is left alone. */
	removeTilt: boolean;
}

export type CompareFailure = "axes" | "noOverlap" | "noCommonPoints" | "tooFew";

export interface Tilt {
	/** Height change in mm across the compared area along each axis. */
	x: number;
	y: number;
	degX: number;
	degY: number;
	determinedX: boolean;
	determinedY: boolean;
}

export function tiltOf(plane: Plane, points: ReadonlyArray<Point>): Tilt {
	const deg = (s: number): number => (Math.atan(s) * 180) / Math.PI;
	return {
		x: plane.slopeX * extent(points.map((p) => p.x)),
		y: plane.slopeY * extent(points.map((p) => p.y)),
		degX: deg(plane.slopeX),
		degY: deg(plane.slopeY),
		determinedX: plane.determinedX,
		determinedY: plane.determinedY,
	};
}

function adjust(z: ReadonlyArray<ReadonlyArray<Cell>>, xs: ReadonlyArray<number>, ys: ReadonlyArray<number>, plane: Plane, opts: RemoveOptions): Array<Array<Cell>> {
	return z.map((row, iy) => row.map((v, ix) => {
		if (v === null) return null;
		let out = v;
		if (opts.removeOffset) out -= plane.mean;
		if (opts.removeTilt) out -= plane.slopeX * ((xs[ix] as number) - plane.cx) + plane.slopeY * ((ys[iy] as number) - plane.cy);
		return out;
	}));
}

export interface Comparison {
	ok: true;
	interpolated: boolean;
	axis0: string;
	axis1: string;
	xs: Array<number>;
	ys: Array<number>;
	/** A and B sampled at the comparison points (null where either is missing). */
	a: Array<Array<Cell>>;
	b: Array<Array<Cell>>;
	/** B - A with the chosen options applied. */
	diff: Array<Array<Cell>>;
	stats: Stats;
	/** Mean of B - A before any removal. */
	offset: number;
	/** RMS of B - A before any removal (about zero). */
	rawRms: number;
	tilt: Tilt;
	/** RMS of B - A after removing the mean only. */
	offsetRemovedRms: number;
	/** RMS and peak-to-valley after removing both mean and tilt: the change in shape. */
	shapeRms: number;
	shapePv: number;
}

export type CompareResult = Comparison | { ok: false; reason: CompareFailure };

export function compareMaps(a: MapData, b: MapData, opts: RemoveOptions): CompareResult {
	if (!sameAxes(a, b)) return { ok: false, reason: "axes" };
	const identical = sameGrid(a, b);
	// Sample on the coarser grid so the finer one is interpolated, not the other way round.
	const target = identical || cellArea(a) >= cellArea(b) ? a : b;
	const other = target === a ? b : a;
	const xs = target.xs.filter((x) => inside(other, x, other.ys[0] as number));
	const ys = target.ys.filter((y) => inside(other, other.xs[0] as number, y));
	if (xs.length === 0 || ys.length === 0) return { ok: false, reason: "noOverlap" };

	let interpolated = false;
	const aOut: Array<Array<Cell>> = [], bOut: Array<Array<Cell>> = [], diff: Array<Array<Cell>> = [];
	for (const y of ys) {
		const ra: Array<Cell> = [], rb: Array<Cell> = [], rd: Array<Cell> = [];
		for (const x of xs) {
			const t = sample(target, x, y);
			const o = identical ? sample(other, other.xs[target.xs.indexOf(x)] as number, other.ys[target.ys.indexOf(y)] as number) : sample(other, x, y);
			if (o && !o.exact) interpolated = true;
			const va = (target === a ? t : o)?.value ?? null;
			const vb = (target === a ? o : t)?.value ?? null;
			ra.push(va);
			rb.push(vb);
			rd.push(va === null || vb === null ? null : vb - va);
		}
		aOut.push(ra);
		bOut.push(rb);
		diff.push(rd);
	}

	const points = pointsOf(xs, ys, diff);
	if (points.length === 0) return { ok: false, reason: "noCommonPoints" };
	const plane = fitPlane(points);
	const shape = adjust(diff, xs, ys, plane, { removeOffset: true, removeTilt: true });
	const shapeStats = statsOf(shape) as Stats;
	const rms = (s: Stats): number => Math.hypot(s.mean, s.deviation);
	const raw = statsOf(diff) as Stats;
	const out = adjust(diff, xs, ys, plane, opts);
	return {
		ok: true,
		interpolated,
		axis0: a.axis0,
		axis1: a.axis1,
		xs, ys,
		a: aOut,
		b: bOut,
		diff: out,
		stats: statsOf(out) as Stats,
		offset: plane.mean,
		rawRms: rms(raw),
		tilt: tiltOf(plane, points),
		offsetRemovedRms: raw.deviation,
		shapeRms: rms(shapeStats),
		shapePv: shapeStats.max - shapeStats.min,
	};
}

export interface Repeatability {
	ok: true;
	maps: number;
	interpolated: boolean;
	axis0: string;
	axis1: string;
	xs: Array<number>;
	ys: Array<number>;
	/** Sample standard deviation and range per point; null unless every map has it. */
	deviation: Array<Array<Cell>>;
	range: Array<Array<Cell>>;
	points: number;
	rmsDeviation: number;
	maxDeviation: number;
	maxRange: number;
}

export type RepeatResult = Repeatability | { ok: false; reason: CompareFailure };

export function repeatability(maps: ReadonlyArray<MapData>, opts: RemoveOptions): RepeatResult {
	if (maps.length < 3) return { ok: false, reason: "tooFew" };
	const first = maps[0] as MapData;
	if (maps.some((m) => !sameAxes(first, m))) return { ok: false, reason: "axes" };
	const target = maps.reduce((best, m) => (cellArea(m) > cellArea(best) ? m : best), first);
	const xs = target.xs.filter((x) => maps.every((m) => inside(m, x, m.ys[0] as number)));
	const ys = target.ys.filter((y) => maps.every((m) => inside(m, m.xs[0] as number, y)));
	if (xs.length === 0 || ys.length === 0) return { ok: false, reason: "noOverlap" };

	let interpolated = false;
	const sampled = maps.map((m) => ys.map((y) => xs.map((x): Cell => {
		const s = sample(m, x, y);
		if (s && !s.exact) interpolated = true;
		return s?.value ?? null;
	})));
	const common = ys.map((_, iy) => xs.map((_x, ix) => sampled.every((g) => g[iy]?.[ix] !== null)));
	const aligned = sampled.map((g) => {
		const masked = g.map((row, iy) => row.map((v, ix) => (common[iy]?.[ix] ? v : null)));
		return adjust(masked, xs, ys, fitPlane(pointsOf(xs, ys, masked)), opts);
	});

	const n = maps.length;
	let points = 0, sumVar = 0, maxDeviation = 0, maxRange = 0;
	const deviation: Array<Array<Cell>> = [], range: Array<Array<Cell>> = [];
	for (let iy = 0; iy < ys.length; iy++) {
		const rd: Array<Cell> = [], rr: Array<Cell> = [];
		for (let ix = 0; ix < xs.length; ix++) {
			if (!common[iy]?.[ix]) { rd.push(null); rr.push(null); continue; }
			const values = aligned.map((g) => g[iy]?.[ix] as number);
			const mean = values.reduce((s, v) => s + v, 0) / n;
			const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
			const sd = Math.sqrt(variance);
			const r = Math.max(...values) - Math.min(...values);
			rd.push(sd);
			rr.push(r);
			points++;
			sumVar += variance;
			maxDeviation = Math.max(maxDeviation, sd);
			maxRange = Math.max(maxRange, r);
		}
		deviation.push(rd);
		range.push(rr);
	}
	if (points === 0) return { ok: false, reason: "noCommonPoints" };
	return {
		ok: true, maps: n, interpolated, axis0: first.axis0, axis1: first.axis1, xs, ys,
		deviation, range, points, rmsDeviation: Math.sqrt(sumVar / points), maxDeviation, maxRange,
	};
}
