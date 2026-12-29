<template>
	<v-container fluid class="pa-2">
		<v-card>
			<v-card-title>{{ tr("title") }}</v-card-title>
			<v-tabs v-model="tab" show-arrows>
				<v-tab v-for="t in tabs" :key="t.id" :value="t.id"><v-icon start>{{ t.icon }}</v-icon>{{ tr(`tabs.${t.id}`) }}</v-tab>
			</v-tabs>
			<v-card-text>
				<v-alert v-if="!lib.connected" type="warning" variant="tonal" class="mb-3" data-test="disconnected" :text="tr('disconnected')" />
				<v-alert v-if="lib.message" :type="lib.message.type" variant="tonal" class="mb-3" closable data-test="message" :text="lib.message.text" @click:close="lib.message = null" />
				<div v-if="lib.progress" class="mb-3">
					<v-progress-linear :model-value="(lib.progress.done / Math.max(lib.progress.total, 1)) * 100" />
					<div class="d-flex align-center ga-2">
						<span class="text-caption">{{ tr("progress", { done: lib.progress.done, total: lib.progress.total }) }}</span>
						<v-btn size="small" @click="lib.cancel()">{{ tr("cancel") }}</v-btn>
					</div>
				</div>
				<v-window v-model="tab">
					<v-window-item value="library"><LibraryPanel :lib="lib" /></v-window-item>
					<v-window-item value="compare"><ComparePanel :lib="lib" /></v-window-item>
					<v-window-item value="repeat"><RepeatPanel :lib="lib" /></v-window-item>
					<v-window-item value="trend"><TrendPanel :lib="lib" /></v-window-item>
					<v-window-item value="auto"><AutomationPanel :lib="lib" /></v-window-item>
					<v-window-item value="about"><AboutTab /></v-window-item>
				</v-window>
			</v-card-text>
		</v-card>
	</v-container>
</template>

<script setup lang="ts">
import { ref } from "vue";

import AboutTab from "./components/AboutTab.vue";
import AutomationPanel from "./components/AutomationPanel.vue";
import ComparePanel from "./components/ComparePanel.vue";
import LibraryPanel from "./components/LibraryPanel.vue";
import RepeatPanel from "./components/RepeatPanel.vue";
import TrendPanel from "./components/TrendPanel.vue";
import { tr } from "./tr";
import { useLibrary } from "./useLibrary";

const lib = useLibrary();
const tab = ref("library");
const tabs = [
	{ id: "library", icon: "mdi-folder-multiple" },
	{ id: "compare", icon: "mdi-compare" },
	{ id: "repeat", icon: "mdi-repeat" },
	{ id: "trend", icon: "mdi-chart-timeline-variant" },
	{ id: "auto", icon: "mdi-script-text-outline" },
	{ id: "about", icon: "mdi-information-outline" },
];
</script>
