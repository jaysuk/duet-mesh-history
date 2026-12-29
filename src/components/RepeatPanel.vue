<template>
	<div>
		<v-alert type="info" variant="tonal" class="mb-3" :text="tr('repeat.caveat')" />
		<v-alert v-if="lib.rows.length < 3" type="info" variant="tonal" :text="tr('failure.tooFew')" />
		<template v-else>
			<v-select v-model="paths" :items="items" :label="tr('repeat.maps')" multiple chips closable-chips data-test="select-many" />
			<RemoveOptions v-model:offset="removeOffset" v-model:tilt="removeTilt" />
			<v-btn color="primary" data-test="repeat" :disabled="paths.length < 3 || lib.busy" :loading="lib.busy" @click="go">{{ tr("repeat.run") }}</v-btn>
		</template>

		<v-alert v-if="outcome && !outcome.ok" type="warning" variant="tonal" class="mt-3" :text="tr(`failure.${outcome.reason}`)" />
		<div v-if="outcome && outcome.ok" class="mt-4" data-test="repeat-result">
			<v-alert v-if="outcome.interpolated" type="info" variant="tonal" class="mb-3" :text="tr('compare.interpolated')" />
			<p class="mb-3">{{ tr("repeat.figures", { maps: outcome.maps, points: outcome.points, rms: mm(outcome.rmsDeviation), max: mm(outcome.maxDeviation), range: mm(outcome.maxRange) }) }}</p>
			<v-row dense>
				<v-col cols="12" md="6"><HeatMap positive :title="tr('repeat.deviation')" :xs="outcome.xs" :ys="outcome.ys" :z="outcome.deviation" :scale="sharedScale([outcome.deviation])" :axis0="outcome.axis0" :axis1="outcome.axis1" /></v-col>
				<v-col cols="12" md="6"><HeatMap positive :title="tr('repeat.range')" :xs="outcome.xs" :ys="outcome.ys" :z="outcome.range" :scale="sharedScale([outcome.range])" :axis0="outcome.axis0" :axis1="outcome.axis1" /></v-col>
			</v-row>
		</div>
	</div>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { sharedScale } from "../model/color";
import { repeatability } from "../model/compare";
import { mm } from "../model/summary";
import { tr } from "../tr";
import type { Library } from "../useLibrary";
import HeatMap from "./HeatMap.vue";
import RemoveOptions from "./RemoveOptions.vue";

const props = defineProps<{ lib: Library }>();

const paths = ref<Array<string>>([]);
const requested = ref<Array<string>>([]);
const removeOffset = ref(true);
const removeTilt = ref(false);

const items = computed(() => props.lib.rows.map((r) => ({ title: `${r.file.name} (${r.date || tr("library.noDate")})`, value: r.file.path })));
const outcome = computed(() => {
	if (!requested.value.length) return null;
	const maps = requested.value.map((p) => props.lib.rows.find((r) => r.file.path === p)?.map?.data);
	if (maps.some((m) => !m)) return null;
	return repeatability(maps as Array<NonNullable<typeof maps[number]>>, { removeOffset: removeOffset.value, removeTilt: removeTilt.value });
});

async function go(): Promise<void> {
	const chosen = paths.value.slice();
	requested.value = [];
	await props.lib.loadMany(chosen);
	requested.value = chosen.filter((p) => props.lib.rows.find((r) => r.file.path === p)?.map);
}
</script>
