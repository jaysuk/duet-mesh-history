/**
 * Plain-language summary of a comparison. Returns i18n keys and parameters so the wording lives in
 * en.json. All thresholds are here and documented in the README.
 */
import type { Comparison } from "./compare";

export const THRESHOLDS = {
	/** A difference whose RMS is below this is treated as noise (mm). */
	negligible: 0.01,
	/** Mean height shift worth mentioning (mm). */
	offset: 0.02,
	/** Tilt across the area worth mentioning (mm). */
	tilt: 0.02,
	/** Shape RMS above this is a real change; between `negligible` and this it is small (mm). */
	shape: 0.03,
	/** Share of the offset-free variance above which one cause "dominates". */
	dominance: 0.7,
};

export interface SummaryLine { key: string; params?: Record<string, string> }

export function mm(v: number): string {
	const s = v.toFixed(3);
	return s === "-0.000" ? "0.000" : s;
}

export function summarise(c: Comparison): Array<SummaryLine> {
	const T = THRESHOLDS;
	if (c.rawRms < T.negligible) return [{ key: "summary.same", params: { rms: mm(c.rawRms) } }];
	const out: Array<SummaryLine> = [];
	const variance = c.offsetRemovedRms ** 2;
	if (c.offsetRemovedRms < T.negligible) {
		out.push({ key: "summary.offsetOnly" });
	} else {
		const shapeShare = variance > 0 ? Math.min(1, c.shapeRms ** 2 / variance) : 0;
		if (1 - shapeShare >= T.dominance) out.push({ key: "summary.mostlyTilt" });
		else if (shapeShare >= T.dominance) out.push({ key: "summary.mostlyShape" });
		else out.push({ key: "summary.mixed" });
	}
	if (Math.abs(c.offset) >= T.offset || c.offsetRemovedRms < T.negligible) {
		out.push({ key: c.offset > 0 ? "summary.offsetUp" : "summary.offsetDown", params: { v: mm(Math.abs(c.offset)) } });
	}
	const tilts: Array<[string, number]> = [[c.axis0, c.tilt.x], [c.axis1, c.tilt.y]];
	for (const [axis, v] of tilts.sort((p, q) => Math.abs(q[1]) - Math.abs(p[1]))) {
		if (Math.abs(v) >= T.tilt) out.push({ key: "summary.tilt", params: { v: mm(Math.abs(v)), axis } });
	}
	const key = c.shapeRms < T.negligible ? "summary.shapeSame" : c.shapeRms < T.shape ? "summary.shapeSmall" : "summary.shapeChanged";
	out.push({ key, params: { rms: mm(c.shapeRms) } });
	if (!c.tilt.determinedX || !c.tilt.determinedY) out.push({ key: "summary.tiltUnknown" });
	return out;
}
