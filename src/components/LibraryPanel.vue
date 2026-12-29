<template>
	<div>
		<div class="d-flex flex-wrap ga-2 mb-3">
			<v-btn color="primary" prepend-icon="mdi-refresh" data-test="refresh" :loading="lib.busy" :disabled="!lib.connected" @click="lib.refresh()">{{ tr("library.read") }}</v-btn>
			<v-btn prepend-icon="mdi-content-save-plus" data-test="save-current" :disabled="!lib.connected || lib.busy || !lib.activeFile" @click="openSave(lib.activeFile!)">{{ tr("library.saveCurrent") }}</v-btn>
			<v-btn prepend-icon="mdi-upload" :disabled="!lib.connected || lib.busy" @click="picker?.click()">{{ tr("library.import") }}</v-btn>
			<v-btn v-if="lib.rows.length" prepend-icon="mdi-download-multiple" data-test="load-all" :disabled="lib.busy" @click="loadAll">{{ tr("library.loadAll") }}</v-btn>
			<input ref="picker" type="file" accept=".csv,text/csv" hidden data-test="picker" @change="onPick" />
		</div>
		<div class="text-caption mb-2">
			{{ lib.activeFile ? tr("library.active", { name: lib.activeFile }) : tr("library.noActive") }}
		</div>

		<v-alert v-for="e in lib.listing?.errors ?? []" :key="e" type="error" variant="tonal" class="mb-2" :text="e" />
		<v-alert v-if="lib.listing && lib.listing.index.status !== 'ok'" type="warning" variant="tonal" class="mb-2" :text="tr(`index.${lib.listing.index.status}`)" />
		<v-alert v-if="!lib.listing" type="info" variant="tonal" :text="tr('library.notRead')" />
		<v-alert v-else-if="!lib.rows.length" type="info" variant="tonal" :text="tr('library.empty')" />

		<v-card v-for="row in lib.rows" :key="row.file.path" variant="outlined" class="mb-2" :data-test="`row-${row.file.name}`">
			<v-card-text class="pb-1">
				<div class="d-flex flex-wrap align-center ga-2">
					<strong class="mh-name">{{ row.file.name }}</strong>
					<v-chip size="x-small">{{ tr(`library.folder.${row.file.folder}`) }}</v-chip>
					<v-chip v-if="row.file.path === lib.activeFile" size="x-small" prepend-icon="mdi-check">{{ tr("library.isActive") }}</v-chip>
				</div>
				<div>{{ row.date || tr("library.noDate") }} <span class="text-caption">({{ tr(`library.date.${row.dateSource}`) }})</span></div>
				<div v-if="row.bedTemp !== null">{{ tr("library.bed", { t: row.bedTemp.toFixed(1) }) }} <span class="text-caption">({{ tr(`library.bedSource.${row.bedSource}`) }})</span></div>
				<div v-else class="text-caption">{{ tr("library.bedUnknown") }}</div>
				<div v-if="extras(row)" class="text-caption">{{ extras(row) }}</div>
				<div v-if="row.map" class="text-body-2">{{ describe(row) }}</div>
				<v-alert v-if="row.error" type="error" density="compact" variant="tonal" :text="row.error" />
				<div v-if="row.note" class="mh-name">{{ row.note }}</div>
			</v-card-text>
			<v-card-actions class="flex-wrap">
				<v-btn v-if="!row.map" size="small" data-test="load" :disabled="lib.busy" @click="lib.loadMany([row.file.path])">{{ tr("library.load") }}</v-btn>
				<v-btn size="small" :disabled="lib.busy" @click="lib.exportFile(row)">{{ tr("library.export") }}</v-btn>
				<v-btn v-if="row.file.folder === 'system'" size="small" data-test="copy" :disabled="lib.busy" @click="openSave(row.file.path)">{{ tr("library.copy") }}</v-btn>
				<template v-else>
					<v-btn size="small" data-test="edit" :disabled="lib.busy" @click="openEdit(row)">{{ tr("library.edit") }}</v-btn>
					<v-btn size="small" data-test="delete" color="error" :disabled="lib.busy" @click="lib.remove(row)">{{ tr("library.delete") }}</v-btn>
				</template>
			</v-card-actions>
		</v-card>

		<MetaDialog v-model="dialog" :title="editing ? tr('meta.editTitle') : tr('meta.saveTitle')" :hint="editing ? '' : tr('meta.saveHint')"
			:bed-temp="offeredTemp" :initial-note="editing?.note ?? ''" @ok="onOk" />
	</div>
</template>

<script setup lang="ts">
import { ref } from "vue";

import { statsOf } from "../model/heightMap";
import type { MapRow } from "../model/library";
import { mm } from "../model/summary";
import { tr } from "../tr";
import type { Library } from "../useLibrary";
import MetaDialog from "./MetaDialog.vue";

const props = defineProps<{ lib: Library }>();

const picker = ref<HTMLInputElement | null>(null);
const dialog = ref(false);
const editing = ref<MapRow | null>(null);
const source = ref("");
const offeredTemp = ref<number | null>(null);

function describe(row: MapRow): string {
	const d = row.map!.data;
	const s = statsOf(d.z);
	const grid = `${d.xs.length} x ${d.ys.length} (${d.axis0}/${d.axis1})`;
	if (!s) return `${grid}: ${tr("library.noPoints")}`;
	return tr("library.stats", { grid, n: s.count, total: s.total, mean: mm(s.mean), dev: mm(s.deviation), min: mm(s.min), max: mm(s.max) });
}

/** Chamber temperature and tool recorded when the map was saved. */
function extras(row: MapRow): string {
	const e = row.entry;
	if (!e) return "";
	return [
		e.chamberTemp === null ? "" : tr("library.chamber", { t: e.chamberTemp.toFixed(1) }),
		e.tool === null ? "" : tr("library.tool", { n: e.tool }),
	].filter(Boolean).join(", ");
}

function openSave(path: string): void {
	editing.value = null;
	source.value = path;
	offeredTemp.value = props.lib.temps.bedTemp;
	dialog.value = true;
}

function openEdit(row: MapRow): void {
	editing.value = row;
	offeredTemp.value = row.bedTemp;
	dialog.value = true;
}

function onOk(note: string, bed: number | null | undefined): void {
	if (editing.value) {
		void props.lib.edit(editing.value.file.name, bed === undefined ? { note } : { note, bedTemp: bed, tempSource: "user" });
	} else {
		void props.lib.save(source.value, note, bed);
	}
}

function loadAll(): void {
	void props.lib.loadMany(props.lib.rows.map((r) => r.file.path));
}

function onPick(e: Event): void {
	const input = e.target as HTMLInputElement;
	const file = input.files?.[0];
	input.value = "";
	if (file) void props.lib.importFile(file);
}
</script>

<style scoped>
.mh-name { overflow-wrap: anywhere; }
</style>
