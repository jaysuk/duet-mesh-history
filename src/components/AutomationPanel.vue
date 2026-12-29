<template>
	<div>
		<p class="mb-2">{{ tr("auto.intro") }}</p>
		<ul class="ml-5 mb-3">
			<li>{{ tr("auto.folder", { path: lib.dirs.history }) }}</li>
			<li>{{ tr("auto.version", { v: minVersion }) }}</li>
			<li>{{ tr("auto.sideEffect") }}</li>
			<li>{{ lib.temps.bedHeater === null ? tr("auto.noBed") : tr("auto.bed", { n: lib.temps.bedHeater }) }}</li>
		</ul>

		<v-btn color="primary" prepend-icon="mdi-file-document-edit-outline" data-test="check-macros" :disabled="!lib.connected || lib.busy" @click="check">{{ tr("auto.check") }}</v-btn>
		<div class="text-caption mt-1 mb-3">{{ tr("auto.checkHelp") }}</div>
		<v-card v-for="p in plans" :key="p.path" variant="outlined" class="mb-3" data-test="macro">
			<v-card-text>
				<div class="font-weight-bold mh-path">{{ p.path }}</div>
				<div class="text-caption">{{ tr(p.name.toLowerCase() === "mesh.g" ? "auto.runs.mesh" : "auto.runs.bed") }}</div>
				<div class="mt-2">{{ tr(`auto.states.${p.state}`) }} {{ reason(p) }}</div>
				<v-btn v-if="p.state !== 'present' && canEdit(p)" class="mt-2" variant="tonal" data-test="review" :disabled="lib.busy" @click="open(p)">
					{{ tr(p.state === "blocked" ? "auto.openEditor" : "auto.review") }}
				</v-btn>
			</v-card-text>
		</v-card>

		<p class="mb-1">{{ tr("auto.manual") }}</p>
		<pre class="mh-code" data-test="snippet">{{ snippet }}</pre>
		<div class="d-flex flex-wrap ga-2 mt-2">
			<v-btn prepend-icon="mdi-content-copy" data-test="copy-snippet" @click="copy">{{ tr("auto.copy") }}</v-btn>
		</div>
		<div v-if="status" class="text-caption mt-1">{{ status }}</div>

		<v-dialog v-model="dialog" max-width="800" scrollable persistent>
			<v-card v-if="current" data-test="macro-dialog">
				<v-card-title class="text-wrap mh-path">{{ tr("auto.dialogTitle", { path: current.path }) }}</v-card-title>
				<v-card-text>
					<v-alert v-if="lib.message?.type === 'error'" type="error" variant="tonal" class="mb-3" :text="lib.message.text" />
					<template v-if="current.state === 'blocked'">
						<v-alert type="info" variant="tonal" class="mb-3" :text="reason(current)" />
						<v-btn size="small" class="mb-3" prepend-icon="mdi-content-copy" @click="copy">{{ tr("auto.copy") }}</v-btn>
						<span v-if="status" class="text-caption ml-2">{{ status }}</span>
					</template>
					<GcodeEditor v-if="editing" v-model="text" :path="current.name" :firmware="lib.firmware" :label="tr('auto.editorLabel', { path: current.path })" />
					<template v-else>
						<div v-if="!changed">{{ tr("auto.noChange") }}</div>
						<div v-else class="mh-diff" tabindex="0" role="region" :aria-label="tr('auto.diffLabel')" data-test="diff">
							<div v-for="(d, i) in diff" :key="i" :class="`mh-${d.type}`">{{ mark[d.type] }} {{ d.text }}</div>
						</div>
					</template>
					<div class="text-caption mt-2">{{ tr(current.before ? "auto.backupNote" : "auto.createNote") }}</div>
				</v-card-text>
				<v-card-actions class="flex-wrap">
					<v-btn data-test="toggle-edit" :disabled="lib.busy" @click="editing = !editing">{{ tr(editing ? "auto.showDiff" : "auto.edit") }}</v-btn>
					<v-spacer />
					<v-btn data-test="macro-cancel" :disabled="lib.busy" @click="dialog = false">{{ tr("auto.cancel") }}</v-btn>
					<v-btn color="primary" variant="tonal" data-test="macro-save" :loading="lib.busy" :disabled="!changed || !lib.connected" @click="save">{{ tr("auto.save") }}</v-btn>
				</v-card-actions>
			</v-card>
		</v-dialog>
	</div>
</template>

<script setup lang="ts">
import { copyText } from "dwc-plugin-runtime";
import { computed, ref, watch } from "vue";

import { diffText, type AutomationPlan } from "../model/automation";
import { buildSnippet, SNIPPET_MIN_RRF } from "../model/snippet";
import { tr } from "../tr";
import type { Library } from "../useLibrary";
import GcodeEditor from "./GcodeEditor.vue";

const props = defineProps<{ lib: Library }>();

const minVersion = SNIPPET_MIN_RRF;
const mark = { same: " ", added: "+", removed: "-" };
const snippet = computed(() => buildSnippet(props.lib.temps.bedHeater));
const status = ref("");

const plans = ref<Array<AutomationPlan>>([]);
const current = ref<AutomationPlan | null>(null);
const dialog = ref(false);
const editing = ref(false);
/** What will be written, with "\n" line ends while it is being edited. */
const text = ref("");

const lf = (s: string): string => s.replace(/\r\n/g, "\n");
const changed = computed(() => current.value !== null && lf(text.value) !== lf(current.value.before ?? ""));
const diff = computed(() => diffText(lf(current.value?.before ?? ""), lf(text.value)));

// The plans belong to the machine they were read from.
watch(() => props.lib.connected, (on) => { if (!on) plans.value = []; });

function reason(p: AutomationPlan): string {
	return p.reason ? tr(`auto.reasons.${p.reason}`, { v: props.lib.firmware ?? "?", min: minVersion }) : "";
}
const canEdit = (p: AutomationPlan): boolean => p.reason !== "firmware" && p.reason !== "encoding";

async function check(): Promise<void> {
	plans.value = (await props.lib.planMacros()) ?? [];
}

function open(p: AutomationPlan): void {
	props.lib.message = null;
	status.value = "";
	current.value = p;
	text.value = p.after;
	editing.value = p.state === "blocked";
	dialog.value = true;
}

async function save(): Promise<void> {
	const p = current.value;
	if (!p) return;
	// The editor works with "\n"; keep the file's own line ends.
	const out = p.before?.includes("\r\n") ? lf(text.value).replace(/\n/g, "\r\n") : text.value;
	if (!(await props.lib.saveMacro(p, out))) return;
	const done = props.lib.message;
	dialog.value = false;
	await check();
	if (!props.lib.message) props.lib.message = done;
}

async function copy(): Promise<void> {
	// copyText falls back to execCommand: navigator.clipboard is missing on plain HTTP, as most Duets are served.
	status.value = tr((await copyText(snippet.value)) ? "auto.copied" : "auto.copyFailed");
}
</script>

<style scoped>
.mh-code, .mh-diff { white-space: pre; overflow-x: auto; font-family: ui-monospace, Consolas, monospace; font-size: 0.78rem; padding: 8px; background: rgba(var(--v-theme-on-surface), 0.06); border-radius: 4px; }
.mh-code { user-select: all; }
.mh-diff { max-height: 50vh; overflow-y: auto; tab-size: 4; }
.mh-diff > div { width: max-content; min-width: 100%; }
.mh-added { background: rgba(var(--v-theme-success), 0.2); }
.mh-removed { background: rgba(var(--v-theme-error), 0.2); }
.mh-same { opacity: 0.7; }
.mh-path { overflow-wrap: anywhere; }
</style>
