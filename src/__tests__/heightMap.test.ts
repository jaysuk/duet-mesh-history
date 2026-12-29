import { describe, expect, it } from "vitest";

import { headerDateOf, parseMap, statsOf } from "../model/heightMap";
import { csv, map, parsed, range } from "./helpers";

const v2 = "RepRapFirmware height map file v2";

describe("parseMap", () => {
	it("reads the header date, coordinates and unprobed points", () => {
		const r = parseMap(csv(map({ xs: range(10, 110, 3), ys: range(0, 50, 2), f: (x, y) => (x === 10 && y === 0 ? null : x / 1000) })));
		expect(r.ok).toBe(true);
		if (!r.ok) return;
		expect(r.map.headerDate).toBe("2026-12-01 10:00");
		expect(r.map.data.xs).toEqual([10, 60, 110]);
		expect(r.map.data.ys).toEqual([0, 50]);
		expect(r.map.data.z[0]).toEqual([null, 0.06, 0.11]);
	});
	it("keeps a probed 0.000 distinct from an unprobed 0", () => {
		const m = parsed(csv(map({ xs: [0, 10], ys: [0], f: (x) => (x ? null : 0) })));
		expect(m.z[0]).toEqual([0, null]);
	});
	it("accepts a header without a date (clock not set)", () => {
		const r = parseMap(csv(map(), null));
		expect(r.ok && r.map.headerDate).toBeNull();
	});
	it("accepts older firmware layouts: no axis letters, one spacing, bare header", () => {
		const old = `${v2}\nxmin,xmax,ymin,ymax,radius,spacing,xnum,ynum\n0.00,20.00,0.00,20.00,-1.00,20.00,2,2\n0.100, 0.200\n0.300, 0\n`;
		const m = parsed(old);
		expect([m.axis0, m.axis1]).toEqual(["X", "Y"]);
		expect(m.z).toEqual([[0.1, 0.2], [0.3, null]]);
		const v1 = `${v2} generated at 2019-05-01 09:30, mean error 0.01, deviation 0.02\nxmin,xmax,ymin,ymax,radius,xspacing,yspacing,xnum,ynum\n0.00,20.00,0.00,30.00,-1.00,20.00,30.00,2,2\n0.1, 0.2\n0.3, 0.4\n`;
		expect(parsed(v1).ys).toEqual([0, 30]);
		expect(headerDateOf(v1)).toBe("2019-05-01 09:30");
	});
	it("handles CRLF, a BOM and axis letters other than X/Y", () => {
		const m = map({ xs: [0, 10], ys: [0, 10] });
		m.axis1 = "U";
		expect(parsed("\ufeff" + csv(m).replace(/\n/g, "\r\n")).axis1).toBe("U");
	});
	it("normalises negative spacing to ascending coordinates", () => {
		const t = `${v2}\naxis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,20.00,0.00,0.00,20.00,-1.00,-20.00,20.00,2,2\n0.100, 0.200\n0.300, 0.400\n`;
		const m = parsed(t);
		expect(m.xs).toEqual([0, 20]);
		expect(m.z[0]).toEqual([0.2, 0.1]);
	});
	it.each([
		["", /header/],
		["garbage", /header/],
		[`${v2}\nwhat\n`, /label/],
		[`${v2}\naxis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,0,20\n`, /parameters/],
		[`${v2}\naxis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,0,20,0,20,-1,20,20,2,2\n0.1, abc\n0.1, 0.2\n`, /number/],
		[`${v2}\naxis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,0,20,0,20,-1,20,20,2,2\n0.1, 0.2\n`, /.+/],
		[`${v2}\naxis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1\nX,Y,0,20,0,20,-1,20,20,0,2\n\n\n`, /grid|.+/],
	])("rejects a corrupt file without throwing (%#)", (text, error) => {
		const r = parseMap(text);
		expect(r.ok).toBe(false);
		if (!r.ok) expect(r.error).toMatch(error);
	});
});

describe("statsOf", () => {
	it("ignores unprobed points and uses the deviation about the mean", () => {
		expect(statsOf([[1, 3, null]])).toEqual({ count: 2, total: 3, mean: 2, deviation: 1, min: 1, max: 3 });
		expect(statsOf([[null]])).toBeNull();
	});
});
