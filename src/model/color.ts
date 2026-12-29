/** Zero-centred blue / white / orange scale, readable with the common colour vision deficiencies. */
type Rgb = [number, number, number];
const LOW: Rgb = [33, 102, 172];
const MID: Rgb = [247, 247, 247];
const HIGH: Rgb = [179, 88, 6];

function mix(a: Rgb, b: Rgb, t: number): Rgb {
	return [0, 1, 2].map((i) => Math.round((a[i] as number) + ((b[i] as number) - (a[i] as number)) * t)) as Rgb;
}

/** `value` over `scale` (the magnitude shown at full colour). */
export function diverging(value: number, scale: number): { fill: string; text: string } {
	const t = scale > 0 ? Math.max(-1, Math.min(1, value / scale)) : 0;
	const [r, g, b] = mix(MID, t < 0 ? LOW : HIGH, Math.abs(t));
	const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
	return { fill: `rgb(${r},${g},${b})`, text: luminance < 140 ? "#ffffff" : "#1a1a1a" };
}

/** One scale for several grids, so side-by-side maps are comparable. Never zero. */
export function sharedScale(grids: ReadonlyArray<ReadonlyArray<ReadonlyArray<number | null>>>): number {
	let max = 0;
	for (const g of grids) {
		for (const row of g) {
			for (const v of row) if (v !== null && Math.abs(v) > max) max = Math.abs(v);
		}
	}
	return max > 0.001 ? max : 0.001;
}
