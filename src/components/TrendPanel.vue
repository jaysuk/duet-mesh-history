<template>
	<div>
		<p class="mb-3">{{ tr("trend.intro") }}</p>
		<v-btn color="primary" data-test="trend-load" :disabled="!saved.length || lib.busy" :loading="lib.busy" @click="load">{{ tr("trend.load") }}</v-btn>
		<v-alert v-if="!saved.length" type="info" variant="tonal" class="mt-3" :text="tr('trend.none')" />
		<template v-else>
			<v-row dense class="mt-2">
				<v-col cols="12" sm="6"><v-select v-model="against" :items="againstItems" :label="tr('trend.against')" data-test="against" /></v-col>
				<v-col cols="12" sm="6"><v-select v-model="metric" :items="metricItems" :label="tr('trend.metric')" /></v-col>
			</v-row>
			<v-alert v-if="excluded" type="warning" variant="tonal" class="mb-2" :text="tr('trend.excluded', { n: excluded })" />
			<v-alert v-if="mixedAreas" type="warning" variant="tonal" class="mb-2" :text="tr('trend.mixedAreas')" />
			<v-alert v-if="!points.length" type="info" variant="tonal" :text="tr('trend.noPoints')" />
			<template v-else>
				<TrendChart :points="points" :x-label="tr(`trend.x.${against}`)" :y-label="`${tr(`trend.metrics.${metric}`)} (mm)`"
					:format-x="formatX" :connect="against === 'date'" :fit="fit?.ok ? fit.fit : null" />
				<div v-if="fit" data-test="fit">{{ fitText }}</div>
				<v-table density="compact" class="mt-2">
					<thead><tr><th>{{ tr("trend.map") }}</th><th>{{ tr(`trend.x.${against}`) }}</th><th>{{ tr(`trend.metrics.${metric}`) }} (mm)</th></tr></thead>
					<tbody>
						<tr v-for="p in points" :key="p.label"><td>{{ p.label }}</td><td>{{ formatX(p.x) }}</td><td>{{ mm(p.y) }}</td></tr>
					</tbody>
				</v-table>
			</template>
		</template>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { formatDate, type MapRow } from "../model/library";
import { mm } from "../model/summary";
import { METRIC_KEYS, metricsOf, temperatureFit, type MetricKey } from "../model/trend";
import { tr } from "../tr";
import type { Library } from "../useLibrary";
import TrendChart from "./TrendChart.vue";

const props = defineProps<{ lib: Library }>();

const against = ref<"date" | "temp">("date");
const metric = ref<MetricKey>("flatRms");
const againstItems = computed(() => (["date", "temp"] as const).map((v) => ({ title: tr(`trend.x.${v}`), value: v })));
const metricItems = computed(() => METRIC_KEYS.map((v) => ({ title: tr(`trend.metrics.${v}`), value: v })));

const saved = computed(() => props.lib.rows.filter((r) => r.file.folder === "history"));
const loaded = computed(() => saved.value.filter((r) => r.map));
/** Only maps using the same axes as the newest one can be compared. */
const comparable = computed(() => {
	const first = loaded.value[0]?.map?.data;
	return loaded.value.filter((r) => r.map!.data.axis0 === first?.axis0 && r.map!.data.axis1 === first?.axis1);
});
const excluded = computed(() => loaded.value.length - comparable.value.length);
const area = (r: MapRow): string => {
	const d = r.map!.data;
	return [d.xs[0], d.xs[d.xs.length - 1], d.ys[0], d.ys[d.ys.length - 1]].map((v) => Math.round(v ?? 0)).join(",");
};
const mixedAreas = computed(() => new Set(comparable.value.map(area)).size > 1);

const points = computed(() => comparable.value.flatMap((r) => {
	const m = metricsOf(r.map!.data);
	const x = against.value === "temp" ? r.bedTemp : Date.parse(r.date.replace(" ", "T"));
	return m && x !== null && Number.isFinite(x) ? [{ x, y: m[metric.value], label: r.file.name }] : [];
}));

const formatX = (x: number): string => (against.value === "temp" ? `${x.toFixed(1)} °C` : formatDate(new Date(x)));
const fit = computed(() => (against.value === "temp" ? temperatureFit(points.value.map((p) => ({ t: p.x, y: p.y }))) : null));
const fitText = computed(() => {
	const f = fit.value;
	if (!f) return "";
	if (!f.ok) return tr(`trend.noFit.${f.reason}`, { n: f.n, spread: f.spread.toFixed(1) });
	return tr("trend.fit", { slope: (f.fit.slope * 10).toFixed(4), n: f.fit.n, r2: f.fit.r2 === null ? "-" : f.fit.r2.toFixed(2) });
});

function load(): void {
	void props.lib.loadMany(saved.value.map((r) => r.file.path));
}
</script>
