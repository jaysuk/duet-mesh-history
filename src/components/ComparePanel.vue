<template>
	<div>
		<v-alert v-if="lib.rows.length < 2" type="info" variant="tonal" :text="tr('compare.needTwo')" />
		<template v-else>
			<v-row dense>
				<v-col cols="12" sm="6"><v-select v-model="pathA" :items="items" :label="tr('compare.a')" data-test="select-a" /></v-col>
				<v-col cols="12" sm="6"><v-select v-model="pathB" :items="items" :label="tr('compare.b')" data-test="select-b" /></v-col>
			</v-row>
			<RemoveOptions v-model:offset="removeOffset" v-model:tilt="removeTilt" />
			<v-btn color="primary" data-test="compare" :disabled="!pathA || !pathB || pathA === pathB || lib.busy" :loading="lib.busy" @click="go">{{ tr("compare.run") }}</v-btn>
		</template>

		<v-alert v-if="failure" type="warning" variant="tonal" class="mt-3" :text="failure" />

		<div v-if="result" class="mt-4" data-test="result">
			<v-alert v-if="result.interpolated" type="info" variant="tonal" class="mb-3" :text="tr('compare.interpolated')" />
			<ul class="ml-5 mb-3">
				<li v-for="(line, i) in summary" :key="i">{{ tr(line.key, line.params) }}</li>
			</ul>
			<v-table density="compact" class="mb-3">
				<tbody>
					<tr v-for="f in figures" :key="f[0]"><td>{{ f[0] }}</td><td>{{ f[1] }}</td></tr>
				</tbody>
			</v-table>
			<v-row dense>
				<v-col cols="12" md="4"><HeatMap :title="tr('compare.a')" :xs="result.xs" :ys="result.ys" :z="result.a" :scale="heightScale" :axis0="result.axis0" :axis1="result.axis1" /></v-col>
				<v-col cols="12" md="4"><HeatMap :title="tr('compare.b')" :xs="result.xs" :ys="result.ys" :z="result.b" :scale="heightScale" :axis0="result.axis0" :axis1="result.axis1" /></v-col>
				<v-col cols="12" md="4"><HeatMap :title="tr('compare.difference')" :xs="result.xs" :ys="result.ys" :z="result.diff" :scale="diffScale" :axis0="result.axis0" :axis1="result.axis1" /></v-col>
			</v-row>
			<div class="d-flex flex-wrap ga-2 mt-3">
				<v-btn prepend-icon="mdi-file-delimited" data-test="csv" @click="exportCsv">CSV</v-btn>
				<v-btn prepend-icon="mdi-image" data-test="png" @click="exportPng">PNG</v-btn>
				<v-btn prepend-icon="mdi-language-markdown" data-test="md" @click="exportMd">Markdown</v-btn>
			</div>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { saveBlob } from "../download";
import { sharedScale } from "../model/color";
import { compareMaps, type RemoveOptions as Options } from "../model/compare";
import { comparisonCsv, comparisonMarkdown, drawComparison } from "../model/exporters";
import { mm, summarise } from "../model/summary";
import { tr } from "../tr";
import type { Library } from "../useLibrary";
import HeatMap from "./HeatMap.vue";
import RemoveOptions from "./RemoveOptions.vue";

const props = defineProps<{ lib: Library }>();

const pathA = ref<string | null>(null);
const pathB = ref<string | null>(null);
const removeOffset = ref(false);
const removeTilt = ref(false);
const requested = ref<[string, string] | null>(null);

const items = computed(() => props.lib.rows.map((r) => ({ title: `${r.file.name} (${r.date || tr("library.noDate")})`, value: r.file.path })));
const options = computed<Options>(() => ({ removeOffset: removeOffset.value, removeTilt: removeTilt.value }));
const rowOf = (path: string) => props.lib.rows.find((r) => r.file.path === path);

const outcome = computed(() => {
	if (!requested.value) return null;
	const [a, b] = requested.value.map((p) => rowOf(p)?.map?.data);
	return a && b ? compareMaps(a, b, options.value) : null;
});
const result = computed(() => (outcome.value?.ok ? outcome.value : null));
const failure = computed(() => {
	if (outcome.value && !outcome.value.ok) return tr(`failure.${outcome.value.reason}`);
	return "";
});
const summary = computed(() => (result.value ? summarise(result.value) : []));
const heightScale = computed(() => (result.value ? sharedScale([result.value.a, result.value.b]) : 1));
const diffScale = computed(() => (result.value ? sharedScale([result.value.diff]) : 1));

const figures = computed<Array<[string, string]>>(() => {
	const r = result.value;
	if (!r) return [];
	const tilt = (v: number, deg: number, known: boolean): string => (known ? `${mm(v)} mm (${deg.toFixed(4)}°)` : tr("compare.unknown"));
	return [
		[tr("figures.points"), String(r.stats.count)],
		[tr("figures.offset"), `${mm(r.offset)} mm`],
		[tr("figures.tilt", { axis: r.axis0 }), tilt(r.tilt.x, r.tilt.degX, r.tilt.determinedX)],
		[tr("figures.tilt", { axis: r.axis1 }), tilt(r.tilt.y, r.tilt.degY, r.tilt.determinedY)],
		[tr("figures.shapeRms"), `${mm(r.shapeRms)} mm`],
		[tr("figures.shapePv"), `${mm(r.shapePv)} mm`],
		[tr("figures.shown"), tr("figures.shownValue", { mean: mm(r.stats.mean), dev: mm(r.stats.deviation), min: mm(r.stats.min), max: mm(r.stats.max) })],
	];
});

async function go(): Promise<void> {
	const paths: [string, string] = [pathA.value!, pathB.value!];
	requested.value = null;
	await props.lib.loadMany(paths);
	if (paths.every((p) => rowOf(p)?.map)) requested.value = paths;
}

const names = (): [string, string] => [rowOf(requested.value![0])!.file.name, rowOf(requested.value![1])!.file.name];

function exportCsv(): void {
	saveBlob("mesh-comparison.csv", new Blob([comparisonCsv(result.value!)], { type: "text/csv" }));
}

function exportPng(): void {
	const [a, b] = names();
	const canvas = document.createElement("canvas");
	if (drawComparison(canvas, result.value!, `${b} - ${a}`)) {
		canvas.toBlob((blob) => { if (blob) saveBlob("mesh-comparison.png", blob); }, "image/png");
	}
}

function exportMd(): void {
	const [a, b] = names();
	const label = (k: string): string => tr(`report.${k}`);
	const text = comparisonMarkdown(result.value!, a, b, options.value, {
		title: label("title"), mapA: tr("compare.a"), mapB: tr("compare.b"), options: label("options"),
		offsetRemoved: label("offsetRemoved"), tiltRemoved: label("tiltRemoved"), none: label("none"),
		interpolated: tr("compare.interpolated"), points: tr("figures.points"), offset: tr("figures.offset"),
		tilt: label("tilt"), shape: tr("figures.shapeRms"), pv: tr("figures.shapePv"), summary: label("summary"),
	}, summary.value, (l) => tr(l.key, l.params));
	saveBlob("mesh-comparison.md", new Blob([text], { type: "text/markdown" }));
}
</script>
