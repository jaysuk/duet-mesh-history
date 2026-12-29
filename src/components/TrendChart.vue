<template>
	<svg viewBox="0 0 600 300" class="mh-chart" role="img" :aria-label="`${yLabel} / ${xLabel}`">
		<g stroke="currentColor" stroke-opacity="0.35">
			<line x1="70" y1="20" x2="70" y2="250" />
			<line x1="70" y1="250" x2="580" y2="250" />
		</g>
		<g fill="currentColor" font-size="13">
			<text x="66" y="24" text-anchor="end">{{ bounds.y1.toFixed(3) }}</text>
			<text x="66" y="250" text-anchor="end">{{ bounds.y0.toFixed(3) }}</text>
			<text x="70" y="268">{{ formatX(bounds.x0) }}</text>
			<text x="580" y="268" text-anchor="end">{{ formatX(bounds.x1) }}</text>
			<text x="325" y="292" text-anchor="middle">{{ xLabel }}</text>
			<text x="70" y="12">{{ yLabel }}</text>
		</g>
		<polyline v-if="connect && points.length > 1" :points="line" fill="none" stroke="currentColor" stroke-opacity="0.5" stroke-width="1.5" />
		<line v-if="fit" :x1="px(bounds.x0)" :y1="py(fit.intercept + fit.slope * bounds.x0)" :x2="px(bounds.x1)"
			:y2="py(fit.intercept + fit.slope * bounds.x1)" stroke="currentColor" stroke-width="1.5" stroke-dasharray="6 4" />
		<circle v-for="(p, i) in points" :key="i" :cx="px(p.x)" :cy="py(p.y)" r="5" fill="rgb(var(--v-theme-primary))">
			<title>{{ p.label }}: {{ p.y.toFixed(3) }} mm</title>
		</circle>
	</svg>
</template>

<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
	points: Array<{ x: number; y: number; label: string }>;
	xLabel: string;
	yLabel: string;
	formatX: (x: number) => string;
	connect?: boolean;
	fit?: { slope: number; intercept: number } | null;
}>();

function range(values: Array<number>, pad: number): [number, number] {
	let lo = Math.min(...values), hi = Math.max(...values);
	if (!values.length) { lo = 0; hi = 1; }
	if (hi - lo < pad) { lo -= pad / 2; hi += pad / 2; }
	return [lo, hi];
}

const bounds = computed(() => {
	const [x0, x1] = range(props.points.map((p) => p.x), 1);
	const [y0, y1] = range(props.points.map((p) => p.y), 0.02);
	return { x0, x1, y0, y1 };
});
const px = (x: number): number => 80 + ((x - bounds.value.x0) / (bounds.value.x1 - bounds.value.x0)) * 490;
const py = (y: number): number => 245 - ((y - bounds.value.y0) / (bounds.value.y1 - bounds.value.y0)) * 220;
const line = computed(() => props.points.slice().sort((a, b) => a.x - b.x).map((p) => `${px(p.x)},${py(p.y)}`).join(" "));
</script>

<style scoped>
.mh-chart { width: 100%; max-height: 360px; }
</style>
