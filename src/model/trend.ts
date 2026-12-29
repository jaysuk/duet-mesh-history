/** Per-map figures over time or bed temperature, with a cautious linear fit against temperature. */
import { tiltOf } from "./compare";
import { pointsOf } from "./grid";
import { statsOf, type MapData, type Stats } from "./heightMap";
import { fitPlane } from "./plane";

export interface TrendMetrics {
	offset: number;
	tiltX: number;
	tiltY: number;
	flatRms: number;
	flatPv: number;
}

export type MetricKey = keyof TrendMetrics;
export const METRIC_KEYS: ReadonlyArray<MetricKey> = ["offset", "tiltX", "tiltY", "flatRms", "flatPv"];

export function metricsOf(map: MapData): TrendMetrics | null {
	const points = pointsOf(map.xs, map.ys, map.z);
	if (points.length === 0) return null;
	const plane = fitPlane(points);
	const tilt = tiltOf(plane, points);
	const residual = [points.map((p) => p.z - plane.mean - plane.slopeX * (p.x - plane.cx) - plane.slopeY * (p.y - plane.cy))];
	const s = statsOf(residual) as Stats;
	return { offset: plane.mean, tiltX: tilt.x, tiltY: tilt.y, flatRms: Math.hypot(s.mean, s.deviation), flatPv: s.max - s.min };
}

/** A slope against temperature is only reported with at least this many points... */
export const MIN_FIT_POINTS = 4;
/** ...spread over at least this many degrees. */
export const MIN_TEMP_SPREAD = 10;

export interface Fit {
	n: number;
	slope: number;
	intercept: number;
	/** null when y does not vary at all, so R squared has no meaning. */
	r2: number | null;
}

export type FitResult = { ok: true; fit: Fit } | { ok: false; reason: "points" | "spread"; n: number; spread: number };

export function temperatureFit(data: ReadonlyArray<{ t: number; y: number }>): FitResult {
	const n = data.length;
	const ts = data.map((d) => d.t);
	const spread = n ? Math.max(...ts) - Math.min(...ts) : 0;
	if (n < MIN_FIT_POINTS) return { ok: false, reason: "points", n, spread };
	if (spread < MIN_TEMP_SPREAD) return { ok: false, reason: "spread", n, spread };
	const mt = ts.reduce((s, v) => s + v, 0) / n;
	const my = data.reduce((s, d) => s + d.y, 0) / n;
	let tt = 0, ty = 0, yy = 0;
	for (const d of data) {
		tt += (d.t - mt) ** 2;
		ty += (d.t - mt) * (d.y - my);
		yy += (d.y - my) ** 2;
	}
	const slope = ty / tt;
	return { ok: true, fit: { n, slope, intercept: my - slope * mt, r2: yy > 1e-12 ? (ty * ty) / (tt * yy) : null } };
}
