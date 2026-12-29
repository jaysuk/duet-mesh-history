<template>
	<figure class="mh-map ma-0">
		<figcaption class="text-subtitle-2">{{ title }}</figcaption>
		<svg :viewBox="`0 0 ${layout.width} ${layout.height}`" class="mh-svg" tabindex="0" role="img"
			:aria-label="`${title}. ${readout}`" @keydown="onKey" @pointerleave="hover = null">
			<defs>
				<pattern :id="hatch" :width="unit / 4" :height="unit / 4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
					<line x1="0" y1="0" x2="0" :y2="unit / 4" stroke="currentColor" :stroke-width="unit / 24" opacity="0.45" />
				</pattern>
			</defs>
			<g v-for="c in layout.cells" :key="`${c.ix},${c.iy}`" :data-unprobed="c.value === null ? 'true' : undefined"
				@pointerenter="hover = c" @click="hover = c">
				<rect :x="c.x" :y="c.y" :width="c.w" :height="c.h" :fill="c.value === null ? `url(#${hatch})` : colour(c.value).fill"
					stroke="currentColor" stroke-opacity="0.2" :stroke-width="unit / 80" />
				<path v-if="c.value === null" :d="cross(c)" stroke="currentColor" :stroke-width="unit / 40" fill="none" />
				<text v-else-if="labels" :x="c.x + c.w / 2" :y="c.y + c.h / 2" :font-size="unit / 4.5" :fill="colour(c.value).text"
					text-anchor="middle" dominant-baseline="middle">{{ mm(c.value) }}</text>
			</g>
			<rect v-if="hover" :x="hover.x" :y="hover.y" :width="hover.w" :height="hover.h" fill="none" stroke="currentColor"
				:stroke-width="unit / 14" pointer-events="none" />
		</svg>
		<div class="text-caption" aria-live="polite">{{ readout }}</div>
		<div class="mh-legend" :style="{ background: gradient }" />
		<div class="d-flex justify-space-between text-caption">
			<span>{{ low }}</span><span v-if="!positive">0</span><span>+{{ mm(scale) }} mm</span>
		</div>
		<div class="text-caption">{{ tr("map.orientation", { x: axis0, y: axis1 }) }}</div>
	</figure>
</template>

<script setup lang="ts">
import { computed, ref, useId } from "vue";

import { diverging } from "../model/color";
import type { Cell } from "../model/heightMap";
import { layoutGrid, type CellBox } from "../model/layout";
import { mm } from "../model/summary";
import { tr } from "../tr";

const props = defineProps<{
	title: string;
	xs: Array<number>;
	ys: Array<number>;
	z: Array<Array<Cell>>;
	scale: number;
	axis0: string;
	axis1: string;
	/** Values cannot be negative (spread maps): the legend starts at zero. */
	positive?: boolean;
}>();

const hatch = `mh-hatch-${useId()}`;
const hover = ref<CellBox | null>(null);
const layout = computed(() => layoutGrid(props.xs, props.ys, props.z));
const unit = computed(() => Math.min(layout.value.cells[0]?.w ?? 10, layout.value.cells[0]?.h ?? 10));
const labels = computed(() => props.xs.length <= 12 && layout.value.cells.length <= 150);
const colour = (v: number) => diverging(v, props.scale);
const gradient = computed(() => {
	const stops = props.positive ? [0, 0.5, 1] : [-1, -0.5, 0, 0.5, 1];
	return `linear-gradient(to right, ${stops.map((s) => diverging(s, 1).fill).join(", ")})`;
});
const low = computed(() => (props.positive ? "0" : `-${mm(props.scale)} mm`));

const cross = (c: CellBox): string =>
	`M${c.x + c.w * 0.3},${c.y + c.h * 0.3}L${c.x + c.w * 0.7},${c.y + c.h * 0.7}M${c.x + c.w * 0.7},${c.y + c.h * 0.3}L${c.x + c.w * 0.3},${c.y + c.h * 0.7}`;

const readout = computed(() => {
	const c = hover.value;
	if (!c) return tr("map.hint");
	const at = `${props.axis0} ${(props.xs[c.ix] ?? 0).toFixed(1)}, ${props.axis1} ${(props.ys[c.iy] ?? 0).toFixed(1)}`;
	return c.value === null ? `${at}: ${tr("map.unprobed")}` : `${at}: ${mm(c.value)} mm`;
});

function onKey(e: KeyboardEvent): void {
	const moves: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
	const move = moves[e.key];
	if (!move) return;
	e.preventDefault();
	const at = hover.value;
	const ix = at ? Math.max(0, Math.min(props.xs.length - 1, at.ix + move[0])) : 0;
	const iy = at ? Math.max(0, Math.min(props.ys.length - 1, at.iy + move[1])) : 0;
	hover.value = layout.value.cells[iy * props.xs.length + ix] ?? null;
}
</script>

<style scoped>
.mh-svg { width: 100%; max-height: 420px; display: block; touch-action: manipulation; }
.mh-legend { height: 10px; border: 1px solid rgba(var(--v-theme-on-surface), 0.3); }
</style>
