<template>
	<div>
		<v-checkbox v-model="offset" density="compact" hide-details :label="tr('options.offset')" />
		<div class="text-caption mb-2">{{ tr("options.offsetHelp") }}</div>
		<v-checkbox v-model="tilt" density="compact" hide-details :label="tr('options.tilt')" />
		<div class="text-caption mb-2">{{ tr("options.tiltHelp") }}</div>
	</div>
</template>

<script setup lang="ts">
import { tr } from "../tr";

const offset = defineModel<boolean>("offset", { required: true });
const tilt = defineModel<boolean>("tilt", { required: true });
</script>
