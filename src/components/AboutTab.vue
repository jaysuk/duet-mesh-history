<template>
	<AboutPanel plugin-id="MeshHistory" title="Mesh History" :description="tr('about.description')" :model="machineStore.model"
		repo="https://github.com/jaysuk/duet-mesh-history" :docs-url="DOCS_URL" :docs-label="tr('about.docs')"
		:update-available="update?.updateAvailable ?? false" :latest-version="update?.latestVersion"
		:checking="checking" :applying="applying" :pending-reload="pendingReload" :auto-check="checksEnabled"
		:extra-actions="extraActions" @check-update="checkNow" @apply-update="applyUpdateNow" @toggle-auto-check="onToggle" />
</template>

<script setup lang="ts">
import { computed, ref } from "vue";

import { useMachineStore } from "@/stores/machine";
import { LogLevel, useUiStore } from "@/stores/ui";

import { AboutPanel, type AboutExtraAction, buildReport, copyReport } from "dwc-plugin-runtime";

import { DOCS_URL, PLUGIN_MANIFEST_ID } from "../model/constants";
import { tr } from "../tr";
import {
	applying, applyUpdateNow, checking, pendingReload, runUpdateCheck, setUpdateChecksEnabled, updateChecksEnabled, updateState as update,
} from "../model/updateCheck";

const machineStore = useMachineStore();
const uiStore = useUiStore();
const checksEnabled = ref(updateChecksEnabled());

function checkNow(): void { void runUpdateCheck({ force: true }); }
function onToggle(on: boolean): void {
	checksEnabled.value = on;
	setUpdateChecksEnabled(on);
	if (on) checkNow();
}

const extraActions = computed<Array<AboutExtraAction>>(() => [{
	label: tr("about.report"),
	icon: "mdi-content-copy",
	onClick: () => {
		void copyReport(buildReport({ pluginId: PLUGIN_MANIFEST_ID, model: machineStore.model, state: {} })).then((ok) => {
			uiStore.makeNotification(ok ? LogLevel.success : LogLevel.warning, tr("title"), tr(ok ? "about.copied" : "about.copyFailed"));
		});
	},
}]);
</script>
