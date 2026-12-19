<!--
	DemoBrowser.vue
	---------------

	One vue-omni-browser over the sample project, with the site's orange theme.
	Used by the live demo at the top of the page and by the screenshot page.
-->
<template>
	<div class="demo-browser">
		<VueOmniBrowser
			ref="browserEl"
			:data="items"
			:data-spec="sampleDataSpec"
			:config="config"
			:theme="theme"
			:instance-id="instanceId"
			v-model:view-mode="viewModeModel"
			v-model:search-query="searchModel"
			v-model:recursive-search="recursiveModel"
		/>
	</div>
</template>
<script setup>

// vue
import { ref, computed, watch } from 'vue';

// the library
import { VueOmniBrowser, VOB } from 'vue-omni-browser';

// our sample project
import { buildSampleData, sampleDataSpec, siteTheme, demoRows } from './sampleData.js';

const props = defineProps({

	// browser theme: 'dark' (the site's orange-on-dark), 'light', or a theme object
	themeName: { type: String, default: 'dark' },

	// initial view mode, one of VOB.VIEW_MODES
	viewMode: { type: String, default: VOB.VIEW_MODES.DETAILS },

	// initial search text, and whether it searches below the current folder
	search: { type: String, default: '' },
	recursive: { type: Boolean, default: false },

	// distinct id when several browsers share the page
	instanceId: { type: String, default: 'demo' },

	// optional extra config merged over the defaults
	extraConfig: { type: Object, default: () => ({}) },
});

const emit = defineEmits(['opened']);

// the browser's own copy of the project (uncontrolled mode: it edits this freely)
const items = ref(buildSampleData());

// two-way bound chrome state, seeded from the props
const viewModeModel = ref(props.viewMode);
const searchModel = ref(props.search);
const recursiveModel = ref(props.recursive);
watch(() => props.viewMode, (v) => viewModeModel.value = v);
watch(() => props.search, (v) => searchModel.value = v);
watch(() => props.recursive, (v) => recursiveModel.value = v);

// theme
const theme = computed(() => props.themeName === 'light'
	? { baseTheme: 'light', accentColor: '#e0661a', selectionColor: 'rgba(255, 122, 26, 0.22)', selectionBorderColor: '#e0661a', rowColorSelected: 'rgba(255, 122, 26, 0.22)' }
	: siteTheme);

// config
const config = computed(() => ({
	dataMode: VOB.DATA_MODE.FLAT,
	multiSelect: true,
	enableMaterialIcons: true,
	virtualRoot: 'project://',
	dataSourceKey: 'site-demo',
	rows: demoRows,
	onOpen: (item) => emit('opened', item),
	...props.extraConfig,
}));

// the browser, for the screenshot page to drive
const browserEl = ref(null);
defineExpose({ api: () => browserEl.value });

</script>
<style lang="scss" scoped>

	// fill whatever box we're given
	.demo-browser {
		position: relative;
		width: 100%;
		height: 100%;
	}

</style>
