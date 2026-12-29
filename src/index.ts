/**
 * Mesh History — entry point. Registers the page (Plugins → Mesh History) and the embeddable widget,
 * and tears both down on `dwcPluginUnloaded`. Loading the plugin makes no machine request.
 */
import { registerEmbeddableComponent, registerPluginMessages, registerRoute, unregisterEmbeddableComponent, unregisterRoute } from "@/plugins";
import Events from "@/utils/events";
import { clearAnnouncedUpdate, installErrorCapture } from "dwc-plugin-runtime";

import MeshHistoryWidget from "./components/MeshHistoryWidget.vue";
import en from "./i18n/en.json";
import MeshHistory from "./MeshHistory.vue";
import { EMBEDDABLE_ID, PLUGIN_ID, PLUGIN_MANIFEST_ID, ROUTE_PATH } from "./model/constants";
import { runUpdateCheck } from "./model/updateCheck";

registerPluginMessages(PLUGIN_ID, { en });

registerRoute(MeshHistory, {
	Plugins: {
		MeshHistory: {
			icon: "mdi-chart-timeline-variant",
			caption: "plugins.meshHistory.menuCaption",
			path: ROUTE_PATH,
		},
	},
});

registerEmbeddableComponent({
	id: EMBEDDABLE_ID,
	pluginId: PLUGIN_MANIFEST_ID,
	caption: "plugins.meshHistory.widget.title",
	icon: "mdi-chart-timeline-variant",
	description: "plugins.meshHistory.widget.description",
	component: MeshHistoryWidget,
	defaultSize: { w: 4, h: 8 },
	machineMode: "any",
});

const uninstallErrorCapture = installErrorCapture();

setTimeout(() => { void runUpdateCheck({ notify: true }); }, 4000);

function onPluginUnloaded(id: string): void {
	if (id === PLUGIN_MANIFEST_ID) {
		unregisterRoute(ROUTE_PATH);
		unregisterEmbeddableComponent(EMBEDDABLE_ID);
		clearAnnouncedUpdate(PLUGIN_MANIFEST_ID);
		uninstallErrorCapture();
		Events.off("dwcPluginUnloaded", onPluginUnloaded);
	}
}
Events.on("dwcPluginUnloaded", onPluginUnloaded);
