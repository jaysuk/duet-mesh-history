import { describe, expect, it } from "vitest";

import { compareMaps, repeatability, type Comparison } from "../model/compare";
import { sample } from "../model/grid";
import type { MapData } from "../model/heightMap";
import { fitPlane } from "../model/plane";
import { summarise } from "../model/summary";
import { metricsOf, temperatureFit } from "../model/trend";
import { map, noise, range } from "./helpers";

const keep = { removeOffset: false, removeTilt: false };
const both = { removeOffset: true, removeTilt: true };
const ok = (a: MapData, b: MapData, o = keep): Comparison => {
	const r = compareMaps(a, b, o);
	if (!r.ok) throw new Error(r.reason);
	return r;
};
const keys = (c: Comparison): Array<string> => summarise(c).map((l) => l.key);
const bowl = (k: number) => (x: number, y: number): number => k * (((x - 100) / 100) ** 2 + ((y - 100) / 100) ** 2);

describe("fitPlane", () => {
	it("recovers a known plane", () => {
		const pts = [0, 50, 100].flatMap((x) => [0, 40].map((y) => ({ x, y, z: 0.2 + 0.001 * x - 0.002 * y })));
		const p = fitPlane(pts);
		expect(p.slopeX).toBeCloseTo(0.001, 10);
		expect(p.slopeY).toBeCloseTo(-0.002, 10);
		expect(p.determinedX && p.determinedY).toBe(true);
	});
	it("handles a single row, a single column and a diagonal without NaN", () => {
		const row = fitPlane([0, 10, 20].map((x) => ({ x, y: 5, z: x / 100 })));
		expect([row.slopeX, row.slopeY]).toEqual([expect.closeTo(0.01, 10), expect.closeTo(0, 10)]);
		expect([row.determinedX, row.determinedY]).toEqual([true, false]);
		const col = fitPlane([0, 10, 20].map((y) => ({ x: 5, y, z: y / 100 })));
		expect([col.determinedX, col.determinedY]).toEqual([false, true]);
		const diag = fitPlane([0, 10, 20].map((v) => ({ x: v, y: v, z: v / 100 })));
		expect(diag.determinedX || diag.determinedY).toBe(false);
		expect(Number.isFinite(diag.slopeX + diag.slopeY)).toBe(true);
	});
	it("does not fit fewer than three points or coincident ones", () => {
		for (const pts of [[], [{ x: 1, y: 1, z: 2 }], [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 1 }], [1, 2, 3].map((z) => ({ x: 4, y: 4, z }))]) {
			const p = fitPlane(pts);
			expect([p.slopeX, p.slopeY, p.determinedX, p.determinedY]).toEqual([0, 0, false, false]);
			expect(Number.isFinite(p.mean)).toBe(true);
		}
	});
});

describe("compareMaps", () => {
	it("measures a pure offset and removes it on request", () => {
		const c = ok(map(), map({ f: () => 0.15 }));
		expect(c.offset).toBeCloseTo(0.15, 10);
		expect(c.shapeRms).toBeCloseTo(0, 10);
		expect(c.interpolated).toBe(false);
		expect(keys(c)).toEqual(["summary.offsetOnly", "summary.offsetUp", "summary.shapeSame"]);
		expect(ok(map(), map({ f: () => 0.15 }), { removeOffset: true, removeTilt: false }).stats.max).toBeCloseTo(0, 10);
	});
	it("measures a pure tilt in mm and degrees", () => {
		const b = map({ f: (_x, y) => 0.0006 * (y - 100) });
		const c = ok(map(), b);
		expect(c.tilt.y).toBeCloseTo(0.12, 10);
		expect(c.tilt.x).toBeCloseTo(0, 10);
		expect(c.tilt.degY).toBeCloseTo((Math.atan(0.0006) * 180) / Math.PI, 10);
		expect(keys(c)).toEqual(["summary.mostlyTilt", "summary.tilt", "summary.shapeSame"]);
		expect(summarise(c)[1]?.params).toEqual({ v: "0.120", axis: "Y" });
		expect(ok(map(), b, { removeOffset: false, removeTilt: true }).stats.max).toBeCloseTo(0, 10);
	});
	it("treats a bowl as shape change that survives both removals", () => {
		const c = ok(map(), map({ f: bowl(0.1) }), both);
		expect(c.tilt.x).toBeCloseTo(0, 10);
		expect(c.shapeRms).toBeGreaterThan(0.03);
		expect(c.stats.mean).toBeCloseTo(0, 10);
		expect(keys(c)).toContain("summary.mostlyShape");
		expect(keys(c)).toContain("summary.shapeChanged");
	});
	it("treats a twist as shape change, not tilt", () => {
		const c = ok(map(), map({ f: (x, y) => 0.1 * ((x - 100) / 100) * ((y - 100) / 100) }));
		expect(c.tilt.x).toBeCloseTo(0, 10);
		expect(c.shapePv).toBeCloseTo(0.2, 10);
		expect(keys(c)[0]).toBe("summary.mostlyShape");
	});
	it("states a small offset when that is the only difference", () => {
		expect(keys(ok(map(), map({ f: () => 0.015 })))).toEqual(["summary.offsetOnly", "summary.offsetUp", "summary.shapeSame"]);
	});
	it("calls low noise no meaningful difference", () => {
		const n = noise(1, 0.003);
		expect(keys(ok(map(), map({ f: () => n() })))).toEqual(["summary.same"]);
	});
	it("reports noise RMS close to its sigma", () => {
		const n = noise(7, 0.02);
		const grid = { xs: range(0, 200, 40), ys: range(0, 200, 40) };
		const c = ok(map(grid), map({ ...grid, f: () => n() }), both);
		expect(c.shapeRms).toBeGreaterThan(0.018);
		expect(c.shapeRms).toBeLessThan(0.022);
	});
	it("skips points missing from either map", () => {
		const c = ok(map({ f: (x) => (x === 0 ? null : 0) }), map({ f: (_x, y) => (y === 0 ? null : 0.1) }));
		expect(c.stats.count).toBe(16);
		expect(c.diff[0]?.[0]).toBeNull();
		expect(c.offset).toBeCloseTo(0.1, 10);
	});
	it("interpolates bilinearly on the coarser grid, never outside", () => {
		const plane = (x: number, y: number): number => 0.001 * x + 0.002 * y;
		const a = map({ xs: range(0, 200, 9), ys: range(0, 200, 9), f: plane });
		const b = map({ xs: range(40, 160, 4), ys: range(-50, 100, 4), f: (x, y) => plane(x, y) + 0.05 });
		const c = ok(a, b);
		expect(c.interpolated).toBe(true);
		expect(c.xs).toEqual([40, 80, 120, 160]);
		expect(c.ys).toEqual([0, 50, 100]);
		for (const v of c.diff.flat()) expect(v).toBeCloseTo(0.05, 10);
		expect(sample(a, 250, 0)).toBeNull();
	});
	it("does not call a subset at identical positions interpolated", () => {
		const c = ok(map(), map({ xs: range(50, 150, 3), ys: range(50, 150, 3), f: () => 1 }));
		expect(c.interpolated).toBe(false);
		expect(c.stats.count).toBe(9);
	});
	it("does not interpolate across an unprobed corner", () => {
		const a = map({ xs: [0, 100], ys: [0, 100], f: (x, y) => (x && y ? null : 1) });
		expect(sample(a, 50, 50)).toBeNull();
		expect(sample(a, 50, 0)?.value).toBe(1);
	});
	it("refuses different axes, no overlap and no common points", () => {
		const u = map();
		u.axis1 = "U";
		expect(compareMaps(map(), u, keep)).toEqual({ ok: false, reason: "axes" });
		expect(compareMaps(map(), map({ xs: range(300, 400, 3) }), keep)).toEqual({ ok: false, reason: "noOverlap" });
		expect(compareMaps(map({ f: (x) => (x < 100 ? 0 : null) }), map({ f: (x) => (x > 100 ? 0 : null) }), keep)).toEqual({ ok: false, reason: "noCommonPoints" });
	});
	it("copes with a single row and says tilt is partly unknown", () => {
		const c = ok(map({ ys: [10] }), map({ ys: [10], f: (x) => x / 1000 }), both);
		expect(c.tilt.x).toBeCloseTo(0.2, 10);
		expect(c.tilt.determinedY).toBe(false);
		expect(c.shapeRms).toBeCloseTo(0, 10);
		expect(keys(c)).toContain("summary.tiltUnknown");
	});
	it("handles 2500 points quickly", () => {
		const g = { xs: range(0, 300, 50), ys: range(0, 300, 50) };
		const started = performance.now();
		const c = ok(map(g), map({ ...g, f: (x, y) => x / 5000 + y / 7000 }), both);
		ok(map(g), map({ xs: range(1, 299, 47), ys: range(1, 299, 47) }));
		expect(performance.now() - started).toBeLessThan(2000);
		expect(c.stats.count).toBe(2500);
	});
});

describe("repeatability", () => {
	it("needs three maps", () => {
		expect(repeatability([map(), map()], keep)).toEqual({ ok: false, reason: "tooFew" });
	});
	it("gives sample deviation and range per point", () => {
		const r = repeatability([map({ f: () => 0.1 }), map({ f: () => 0.2 }), map({ f: () => 0.3 })], keep);
		if (!r.ok) throw new Error(r.reason);
		expect(r.rmsDeviation).toBeCloseTo(0.1, 10);
		expect(r.maxRange).toBeCloseTo(0.2, 10);
	});
	it("removes per-map offset and tilt before measuring spread", () => {
		const maps = [0, 1, 2].map((i) => map({ f: (x, y) => i * 0.1 + i * 0.001 * x + bowl(0.1)(x, y) }));
		const r = repeatability(maps, both);
		expect(r.ok && r.rmsDeviation).toBeCloseTo(0, 10);
	});
	it("recovers the noise level and only uses points every map has", () => {
		const n = noise(3, 0.01);
		const g = { xs: range(0, 200, 30), ys: range(0, 200, 30) };
		const maps = Array.from({ length: 8 }, (_, i) => map({ ...g, f: (x, y) => (i === 0 && x === 0 && y === 0 ? null : n()) }));
		const r = repeatability(maps, { removeOffset: true, removeTilt: false });
		if (!r.ok) throw new Error(r.reason);
		expect(r.points).toBe(899);
		expect(r.rmsDeviation).toBeGreaterThan(0.009);
		expect(r.rmsDeviation).toBeLessThan(0.011);
	});
});

describe("trend", () => {
	it("splits offset, tilt and flatness", () => {
		const m = metricsOf(map({ f: (x, y) => 0.5 + 0.0005 * x + bowl(0.1)(x, y) }))!;
		expect(m.tiltX).toBeCloseTo(0.1, 10);
		expect(m.tiltY).toBeCloseTo(0, 10);
		expect(m.flatPv).toBeCloseTo(0.2, 10);
		expect(metricsOf(map({ f: () => null }))).toBeNull();
	});
	it("fits only with enough points and temperature spread", () => {
		const pts = [20, 40, 60, 80].map((t) => ({ t, y: 0.001 * t + 0.02 }));
		const r = temperatureFit(pts);
		expect(r.ok && r.fit.slope).toBeCloseTo(0.001, 10);
		expect(r.ok && r.fit.r2).toBeCloseTo(1, 10);
		expect(temperatureFit(pts.slice(0, 3))).toMatchObject({ ok: false, reason: "points" });
		expect(temperatureFit([60, 61, 62, 63].map((t) => ({ t, y: t })))).toMatchObject({ ok: false, reason: "spread" });
		const flat = temperatureFit([20, 40, 60, 80].map((t) => ({ t, y: 1 })));
		expect(flat.ok && flat.fit.r2).toBeNull();
		expect(temperatureFit([])).toMatchObject({ ok: false, n: 0 });
	});
});
