/** Geometry for drawing a grid in mm units with Y up (front left is bottom left). */
import type { Cell } from "./heightMap";

export interface CellBox {
	ix: number; iy: number;
	x: number; y: number; w: number; h: number;
	value: Cell;
}

export interface Layout { width: number; height: number; cells: Array<CellBox> }

function step(list: ReadonlyArray<number>): number {
	return list.length > 1 ? ((list[list.length - 1] as number) - (list[0] as number)) / (list.length - 1) : 0;
}

export function layoutGrid(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>, z: ReadonlyArray<ReadonlyArray<Cell>>): Layout {
	const sx = step(xs) || step(ys) || 10;
	const sy = step(ys) || sx;
	const x0 = xs[0] ?? 0;
	const y1 = ys[ys.length - 1] ?? 0;
	const cells: Array<CellBox> = [];
	ys.forEach((y, iy) => {
		xs.forEach((x, ix) => {
			cells.push({ ix, iy, x: x - x0, y: y1 - y, w: sx, h: sy, value: z[iy]?.[ix] ?? null });
		});
	});
	return {
		width: (xs.length ? (xs[xs.length - 1] as number) - x0 : 0) + sx,
		height: (ys.length ? y1 - (ys[0] as number) : 0) + sy,
		cells,
	};
}
