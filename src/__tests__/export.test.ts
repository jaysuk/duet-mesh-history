import { describe, expect, it, vi } from "vitest";

import { compareMaps, type Comparison } from "../model/compare";
import { diverging, sharedScale } from "../model/color";
import { comparisonCsv, comparisonMarkdown, drawComparison, type ReportLabels } from "../model/exporters";
import { layoutGrid } from "../model/layout";
import { summarise } from "../model/summary";
import { map } from "./helpers";

const c = compareMaps(map({ xs: [0, 100], ys: [0, 50] }), map({ xs: [0, 100], ys: [0, 50], f: (x, y) => (x && y ? null : 0.1) }), { removeOffset: false, removeTilt: false }) as Comparison;
const labels = Object.fromEntries(["title", "mapA", "mapB", "options", "offsetRemoved", "tiltRemoved", "none", "interpolated", "points", "offset", "tilt", "shape", "pv", "summary"].map((k) => [k, k])) as unknown as ReportLabels;

describe("layout", () => {
	it("puts the front left point bottom left with true aspect ratio", () => {
		const l = layoutGrid([-100, 0, 100], [0, 50], [[1, 2, 3], [4, null, 6]]);
		expect([l.width, l.height]).toEqual([300, 100]);
		expect(l.cells[0]).toMatchObject({ x: 0, y: 50, w: 100, h: 50, value: 1 });
		expect(l.cells[3]).toMatchObject({ y: 0, value: 4 });
	});
	it("copes with a single row or column", () => {
		expect(layoutGrid([0, 10, 20], [5], [[0, 0, 0]])).toMatchObject({ width: 30, height: 10 });
		expect(layoutGrid([5], [0, 10], [[0], [0]])).toMatchObject({ width: 10, height: 20 });
	});
});

describe("colour", () => {
	it("is zero centred and clamps", () => {
		expect(diverging(0, 1).fill).toBe("rgb(247,247,247)");
		expect(diverging(-5, 1).fill).toBe("rgb(33,102,172)");
		expect(diverging(5, 1).fill).toBe("rgb(179,88,6)");
		expect(sharedScale([[[0.1, null]], [[-0.4]]])).toBe(0.4);
		expect(sharedScale([[[0]]])).toBe(0.001);
	});
});

describe("export", () => {
	it("writes CSV with blanks for unprobed points", () => {
		const lines = comparisonCsv(c).trim().split("\r\n");
		expect(lines[0]).toBe("X,Y,A,B,difference");
		expect(lines).toHaveLength(5);
		expect(lines[4]).toBe("100.00,50.00,0.0000,,");
	});
	it("writes Markdown with escaped names", () => {
		const text = comparisonMarkdown(c, "a_b|c\n# x.csv", "d.csv", { removeOffset: true, removeTilt: false }, labels, summarise(c), (l) => l.key);
		expect(text).toContain("a\\_b\\|c \\# x.csv");
		expect(text).toContain("options: offsetRemoved");
		expect(text).toContain("- summary.");
	});
	it("draws to a canvas and marks unprobed cells", () => {
		const ctx = { fillRect: vi.fn(), strokeRect: vi.fn(), fillText: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };
		const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
		expect(drawComparison(canvas, c, "t")).toBe(true);
		expect(ctx.strokeRect).toHaveBeenCalledTimes(1);
		expect(canvas.width).toBeGreaterThan(400);
		expect(drawComparison({ getContext: () => null } as unknown as HTMLCanvasElement, c, "t")).toBe(false);
	});
});
