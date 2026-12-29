/** Least-squares plane fit that stays finite for degenerate inputs (no NaN, no division by zero). */
export interface Point { x: number; y: number; z: number }

export interface Plane {
	/** Value of the plane at the centroid (= mean z). */
	mean: number;
	cx: number;
	cy: number;
	/** dz/dx and dz/dy. Zero where the data cannot determine them. */
	slopeX: number;
	slopeY: number;
	determinedX: boolean;
	determinedY: boolean;
}

export function fitPlane(points: ReadonlyArray<Point>): Plane {
	const n = points.length;
	const flat: Plane = { mean: 0, cx: 0, cy: 0, slopeX: 0, slopeY: 0, determinedX: false, determinedY: false };
	if (n === 0) return flat;
	let sx = 0, sy = 0, sz = 0;
	for (const p of points) { sx += p.x; sy += p.y; sz += p.z; }
	const cx = sx / n, cy = sy / n, mean = sz / n;
	const base: Plane = { ...flat, mean, cx, cy };
	if (n < 3) return base;

	let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0;
	for (const p of points) {
		const dx = p.x - cx, dy = p.y - cy, dz = p.z - mean;
		xx += dx * dx; xy += dx * dy; yy += dy * dy; xz += dx * dz; yz += dy * dz;
	}

	// Eigen-decomposition of the 2x2 position covariance; directions without spread are dropped.
	const half = (xx + yy) / 2;
	const disc = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
	const l1 = half + disc, l2 = half - disc;
	if (!(l1 > 1e-9)) return base;
	const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
	const v1: [number, number] = [Math.cos(angle), Math.sin(angle)];
	const v2: [number, number] = [-v1[1], v1[0]];
	let slopeX = 0, slopeY = 0;
	const use = (v: [number, number], l: number): void => {
		const k = (v[0] * xz + v[1] * yz) / l;
		slopeX += k * v[0];
		slopeY += k * v[1];
	};
	use(v1, l1);
	const full = l2 > 1e-9 * l1;
	if (full) use(v2, l2);
	return {
		...base,
		slopeX,
		slopeY,
		determinedX: full || Math.abs(v1[0]) > 0.999999,
		determinedY: full || Math.abs(v1[1]) > 0.999999,
	};
}
