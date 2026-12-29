<template>
	<v-dialog :model-value="modelValue" max-width="460" @update:model-value="emit('update:modelValue', $event)">
		<v-card :title="title">
			<v-card-text>
				<p v-if="hint" class="mb-3">{{ hint }}</p>
				<v-text-field v-model="temp" type="number" step="0.1" :label="tr('meta.bedTemp')" :hint="tr('meta.bedHint')" persistent-hint clearable />
				<v-text-field v-model="note" :label="tr('meta.note')" maxlength="200" class="mt-3" />
			</v-card-text>
			<v-card-actions>
				<v-spacer />
				<v-btn @click="emit('update:modelValue', false)">{{ tr("cancel") }}</v-btn>
				<v-btn color="primary" data-test="meta-ok" @click="ok">{{ tr("save") }}</v-btn>
			</v-card-actions>
		</v-card>
	</v-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";

import { tr } from "../tr";

const props = defineProps<{ modelValue: boolean; title: string; hint?: string; bedTemp: number | null; initialNote: string }>();
const emit = defineEmits<{
	"update:modelValue": [open: boolean];
	/** bed: undefined = left as offered; null = cleared. */
	ok: [note: string, bed: number | null | undefined];
}>();

const temp = ref<string | number | null>("");
const note = ref("");
const offered = ref("");

watch(() => props.modelValue, (open) => {
	if (!open) return;
	offered.value = props.bedTemp === null ? "" : String(props.bedTemp);
	temp.value = offered.value;
	note.value = props.initialNote;
}, { immediate: true });

function ok(): void {
	const text = String(temp.value ?? "").trim();
	const value = text === "" ? null : Number(text);
	const bed = text === offered.value ? undefined : value !== null && Number.isFinite(value) ? value : null;
	emit("ok", note.value.trim(), bed);
	emit("update:modelValue", false);
}
</script>
