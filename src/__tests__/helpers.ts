import { parseMap, type Cell, type MapData } from "../model/heightMap";

export interface Spec {
	xs?: Array<number>;
	ys?: Array<number>;
	f?: (x: number, y: number) => number | null;
}

export const range = (from: number, to: number, n: number): Array<number> =>
	Array.from({ length: n }, (_, i) => (n === 1 ? from : from + ((to - from) * i) / (n - 1)));

export function map({ xs = range(0, 200, 5), ys = range(0, 200, 5), f = () => 0 }: Spec = {}): MapData {
	return { axis0: "X", axis1: "Y", xs, ys, radius: -1, z: ys.map((y) => xs.map((x): Cell => f(x, y))) };
}

/** A file laid out as HeightMap::SaveToFile writes it (values %7.3f, unprobed "      0"). */
export function csv(m: MapData, date: string | null = "2026-12-01 10:00"): string {
	const step = (l: Array<number>): number => (l.length > 1 ? ((l[l.length - 1] as number) - (l[0] as number)) / (l.length - 1) : 10);
	const head = `RepRapFirmware height map file v2${date ? ` generated at ${date}` : ""}, min error -0.100, max error 0.100, mean 0.000, deviation 0.050`;
	const params = `${m.axis0},${m.axis1},${m.xs[0]!.toFixed(2)},${m.xs[m.xs.length - 1]!.toFixed(2)},${m.ys[0]!.toFixed(2)},${m.ys[m.ys.length - 1]!.toFixed(2)},-1.00,${step(m.xs).toFixed(2)},${step(m.ys).toFixed(2)},${m.xs.length},${m.ys.length}`;
	const rows = m.z.map((r) => r.map((v) => (v === null ? "      0" : v.toFixed(3).padStart(7))).join(","));
	return [head, "axis0,axis1,min0,max0,min1,max1,radius,spacing0,spacing1,num0,num1", params, ...rows, ""].join("\n");
}

export function parsed(text: string): MapData {
	const r = parseMap(text);
	if (!r.ok) throw new Error(r.error);
	return r.map.data;
}

/** Deterministic Gaussian noise (mulberry32 + Box-Muller). */
export function noise(seed: number, sigma: number): () => number {
	let a = seed >>> 0;
	const rand = (): number => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	return () => sigma * Math.sqrt(-2 * Math.log(rand() || 1e-12)) * Math.cos(2 * Math.PI * rand());
}
