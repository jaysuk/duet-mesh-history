<template>
	<div ref="host" class="mh-editor" />
</template>

<script setup lang="ts">
import { lintGutter } from "@codemirror/lint";
import { EditorView } from "@codemirror/view";
import {
	createEditorInstance, createThemeController, gcodeCompletion, gcodeLanguage, gcodeLintUi, gcodeLiveCheck, type EditorInstance,
} from "dwc-gcode-editor";
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";

import { useSettingsStore } from "@/stores/settings";

/** `modelValue` is only read when the editor opens; after that the editor owns the text. */
const props = defineProps<{ modelValue: string; path: string; firmware: string | null; label: string }>();
const emit = defineEmits<{ "update:modelValue": [value: string] }>();

const settings = useSettingsStore() as unknown as { darkTheme?: boolean };
const host = ref<HTMLElement | null>(null);
// shallowRef: Vue must not proxy a live EditorView.
const instance = shallowRef<EditorInstance | null>(null);
const theme = createThemeController(settings.darkTheme === true);

onMounted(() => {
	instance.value = createEditorInstance({
		doc: props.modelValue,
		parent: host.value as HTMLElement,
		extensions: [
			gcodeLanguage, theme.extension, gcodeCompletion(), gcodeLintUi(), lintGutter(),
			gcodeLiveCheck({ getOptions: () => ({ path: props.path, firmwareVersion: props.firmware ?? "0.0.0" }) }),
			EditorView.contentAttributes.of({ "aria-label": props.label }),
			EditorView.updateListener.of((u) => { if (u.docChanged) emit("update:modelValue", u.state.doc.toString()); }),
		],
	});
});
watch(() => settings.darkTheme === true, (dark) => { if (instance.value) theme.setDark(instance.value.view, dark); });
onBeforeUnmount(() => { instance.value?.destroy(); instance.value = null; });

defineExpose({ instance });
</script>

<style scoped>
.mh-editor { border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 4px; overflow: hidden; }
.mh-editor :deep(.cm-editor) { max-height: 50vh; }
.mh-editor :deep(.cm-scroller) { overflow: auto; font-family: ui-monospace, Consolas, monospace; font-size: 0.8rem; }
</style>
