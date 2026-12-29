<template>
	<v-card class="h-100 d-flex flex-column" variant="flat">
		<v-card-text class="flex-grow-1 overflow-auto">
			<v-btn size="small" color="primary" data-test="widget-compare" :disabled="!lib.connected || lib.busy" :loading="lib.busy" @click="go">{{ tr("widget.compare") }}</v-btn>
			<v-alert v-if="!lib.connected" type="info" density="compact" variant="tonal" class="mt-2" :text="tr('disconnected')" />
			<v-alert v-if="lib.message" :type="lib.message.type" density="compact" variant="tonal" class="mt-2" :text="lib.message.text" />
			<v-alert v-if="note" type="info" density="compact" variant="tonal" class="mt-2" :text="note" />
			<div v-if="result" class="mt-2" data-test="widget-result">
				<div class="text-caption">{{ tr("widget.pair", { a: names[0], b: names[1] }) }}</div>
				<ul class="ml-4">
					<li v-for="(line, i) in summarise(result)" :key="i">{{ tr(line.key, line.params) }}</li>
				</ul>
				<div v-if="result.interpolated" class="text-caption">{{ tr("compare.interpolated") }}</div>
			</div>
		</v-card-text>
	</v-card>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { compareMaps, type Comparison } from "../model/compare";
import { latestTwo } from "../model/library";
import { summarise } from "../model/summary";
import { tr } from "../tr";
import { useLibrary } from "../useLibrary";

const lib = useLibrary();
const result = ref<Comparison | null>(null);
const names = ref<[string, string]>(["", ""]);
const note = ref("");

async function go(): Promise<void> {
	result.value = null;
	note.value = "";
	await lib.refresh();
	if (!lib.listing) return;
	const [newer, older] = latestTwo(lib.listing.files);
	if (!newer || !older) { note.value = tr("widget.needTwo"); return; }
	await lib.loadMany([older.path, newer.path]);
	const [a, b] = [older, newer].map((f) => lib.rows.find((r) => r.file.path === f.path)?.map?.data);
	if (!a || !b) { note.value = tr("widget.unreadable"); return; }
	const c = compareMaps(a, b, { removeOffset: false, removeTilt: false });
	if (!c.ok) { note.value = tr(`failure.${c.reason}`); return; }
	names.value = [older.name, newer.name];
	result.value = c;
}
</script>
