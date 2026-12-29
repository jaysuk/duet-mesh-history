<template>
	<div>
		<p class="mb-2">{{ tr("auto.intro") }}</p>
		<ul class="ml-5 mb-3">
			<li>{{ tr("auto.folder", { path: lib.dirs.history }) }}</li>
			<li>{{ tr("auto.version", { v: minVersion }) }}</li>
			<li>{{ tr("auto.sideEffect") }}</li>
			<li>{{ lib.temps.bedHeater === null ? tr("auto.noBed") : tr("auto.bed", { n: lib.temps.bedHeater }) }}</li>
		</ul>
		<pre class="mh-code" data-test="snippet">{{ snippet }}</pre>
		<div class="d-flex flex-wrap ga-2 mt-2">
			<v-btn prepend-icon="mdi-content-copy" data-test="copy-snippet" @click="copy">{{ tr("auto.copy") }}</v-btn>
		</div>
		<div v-if="status" class="text-caption mt-1">{{ status }}</div>
	</div>
</template>

<script setup lang="ts">
import { copyText } from "dwc-plugin-runtime";
import { computed, ref } from "vue";

import { buildSnippet, SNIPPET_MIN_RRF } from "../model/snippet";
import { tr } from "../tr";
import type { Library } from "../useLibrary";

const props = defineProps<{ lib: Library }>();

const minVersion = SNIPPET_MIN_RRF;
const snippet = computed(() => buildSnippet(props.lib.temps.bedHeater));
const status = ref("");

async function copy(): Promise<void> {
	// copyText falls back to execCommand: navigator.clipboard is missing on plain HTTP, as most Duets are served.
	status.value = tr((await copyText(snippet.value)) ? "auto.copied" : "auto.copyFailed");
}
</script>

<style scoped>
.mh-code { white-space: pre; overflow-x: auto; font-size: 0.78rem; padding: 8px; user-select: all; background: rgba(var(--v-theme-on-surface), 0.06); border-radius: 4px; }
</style>
