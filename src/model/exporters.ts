/** Comparison export as CSV, Markdown and a canvas drawing (for PNG). */
import type { Comparison, RemoveOptions } from "./compare";
import { diverging, sharedScale } from "./color";
import { layoutGrid } from "./layout";
import { mm, type SummaryLine } from "./summary";

export function comparisonCsv(c: Comparison): string {
	const out = [`${c.axis0},${c.axis1},A,B,difference`];
	const cell = (v: number | null | undefined): string => (v === null || v === undefined ? "" : v.toFixed(4));
	c.ys.forEach((y, iy) => c.xs.forEach((x, ix) => {
		out.push([x.toFixed(2), y.toFixed(2), cell(c.a[iy]?.[ix]), cell(c.b[iy]?.[ix]), cell(c.diff[iy]?.[ix])].join(","));
	}));
	return out.join("\r\n") + "\r\n";
}

export interface ReportLabels {
	title: string; mapA: string; mapB: string;
	options: string; offsetRemoved: string; tiltRemoved: string; none: string;
	interpolated: string; points: string; offset: string; tilt: string; shape: string; pv: string; summary: string;
}

/** Names and note text are user data: keep them from breaking the Markdown structure. */
function md(s: string): string {
	return s.replace(/[\r\n]+/g, " ").replace(/([\\`*_[\]<>|#])/g, "\\$1");
}

export function comparisonMarkdown(
	c: Comparison, nameA: string, nameB: string, opts: RemoveOptions,
	labels: ReportLabels, summary: ReadonlyArray<SummaryLine>, say: (line: SummaryLine) => string,
): string {
	const applied = [opts.removeOffset ? labels.offsetRemoved : "", opts.removeTilt ? labels.tiltRemoved : ""].filter(Boolean);
	const lines = [
		`# ${labels.title}`, "",
		`- ${labels.mapA}: ${md(nameA)}`,
		`- ${labels.mapB}: ${md(nameB)}`,
		`- ${labels.options}: ${applied.join(", ") || labels.none}`,
		`- ${labels.points}: ${c.stats.count}`,
		`- ${labels.offset}: ${mm(c.offset)} mm`,
		`- ${labels.tilt}: ${c.axis0} ${mm(c.tilt.x)} mm (${c.tilt.degX.toFixed(4)}°), ${c.axis1} ${mm(c.tilt.y)} mm (${c.tilt.degY.toFixed(4)}°)`,
		`- ${labels.shape}: ${mm(c.shapeRms)} mm`,
		`- ${labels.pv}: ${mm(c.shapePv)} mm`,
	];
	if (c.interpolated) lines.push(`- ${labels.interpolated}`);
	lines.push("", `## ${labels.summary}`, "", ...summary.map((l) => `- ${say(l)}`));
	return lines.join("\n") + "\n";
}

/** Draws the difference map with its legend; white background so the PNG reads anywhere. */
export function drawComparison(canvas: HTMLCanvasElement, c: Comparison, title: string): boolean {
	const ctx = canvas.getContext("2d");
	if (!ctx) return false;
	const layout = layoutGrid(c.xs, c.ys, c.diff);
	const scale = sharedScale([c.diff]);
	const size = 800;
	const k = size / Math.max(layout.width, layout.height);
	const left = 20, top = 40;
	canvas.width = Math.max(Math.ceil(layout.width * k) + 40, 440);
	canvas.height = Math.ceil(layout.height * k) + 110;
	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.fillStyle = "#1a1a1a";
	ctx.font = "16px sans-serif";
	ctx.fillText(title, left, 24);
	ctx.font = "11px sans-serif";
	for (const cell of layout.cells) {
		const x = left + cell.x * k, y = top + cell.y * k, w = cell.w * k, h = cell.h * k;
		if (cell.value === null) {
			ctx.strokeStyle = "#888888";
			ctx.strokeRect(x, y, w, h);
			ctx.beginPath();
			ctx.moveTo(x, y); ctx.lineTo(x + w, y + h);
			ctx.moveTo(x + w, y); ctx.lineTo(x, y + h);
			ctx.stroke();
			continue;
		}
		const col = diverging(cell.value, scale);
		ctx.fillStyle = col.fill;
		ctx.fillRect(x, y, w, h);
		if (w >= 40) {
			ctx.fillStyle = col.text;
			ctx.fillText(mm(cell.value), x + 3, y + h / 2 + 4);
		}
	}
	const ly = top + layout.height * k + 20;
	for (let i = 0; i < 200; i++) {
		ctx.fillStyle = diverging(((i / 199) * 2 - 1) * scale, scale).fill;
		ctx.fillRect(left + i * 2, ly, 2, 14);
	}
	ctx.fillStyle = "#1a1a1a";
	ctx.fillText(`-${mm(scale)} mm`, left, ly + 30);
	ctx.fillText("0", left + 197, ly + 30);
	ctx.fillText(`+${mm(scale)} mm`, left + 340, ly + 30);
	ctx.fillText(`${c.axis0} →, ${c.axis1} ↑`, left, ly + 48);
	return true;
}
