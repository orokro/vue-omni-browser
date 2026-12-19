<!--
	Shots.vue
	---------

	Puts the demo browser into the state named by `?shot=` and sets `window.__shotReady`
	once it has settled. @see scripts/shots.mjs, which lists the shots.
-->
<template>
	<div class="stage" :style="{ width: shot.w + 'px', height: shot.h + 'px' }">
		<div v-if="shot.pair" class="pair">
			<DemoBrowser ref="b1" instance-id="left" :view-mode="shot.view" />
			<DemoBrowser ref="b2" instance-id="right" view-mode="icons" />
		</div>
		<DemoBrowser
			v-else
			ref="b1"
			:theme-name="shot.theme || 'dark'"
			:view-mode="shot.view"
			:search="shot.search || ''"
			:recursive="!!shot.recursive"
		/>
		<PNPDragLayer />
	</div>
</template>
<script setup>

import { ref, onMounted, nextTick } from 'vue';
import { VOB } from 'vue-omni-browser';
import DemoBrowser from '../demo/DemoBrowser.vue';

const SHOTS = {
	details:   { view: VOB.VIEW_MODES.DETAILS, path: 'art/backgrounds', select: ['art/backgrounds/neon_city.png', 'art/backgrounds/aurora.png'], h: 380 },
	icons:     { view: VOB.VIEW_MODES.ICONS,   path: 'art', select: ['art/cover_art.png'], h: 330 },
	columns:   { view: VOB.VIEW_MODES.COLUMNS, path: 'art/sprites', select: ['art/sprites/hero_run.png'], h: 330 },
	tree:      { view: VOB.VIEW_MODES.TREE,    path: null, select: ['art/sprites/coin.png'], h: 480 },
	list:      { view: VOB.VIEW_MODES.LIST,    path: 'audio/sfx', select: ['audio/sfx/coin.wav'], h: 330 },
	search:    { view: VOB.VIEW_MODES.LIST,    path: null, recursive: true, h: 480 },
	context:   { view: VOB.VIEW_MODES.DETAILS, path: 'audio/sfx', select: [], h: 400 },
	rename:    { view: VOB.VIEW_MODES.DETAILS, path: 'docs', select: ['docs/level_ideas.md'], h: 300 },
	light:     { view: VOB.VIEW_MODES.ICONS,   path: 'art/sprites', select: ['art/sprites/coin.png'], theme: 'light', h: 300 },
	pair:      { view: VOB.VIEW_MODES.DETAILS, path: 'audio/music', pair: true, w: 1100, h: 330 },
};

const name = new URLSearchParams(location.search).get('shot') || 'details';
const shot = { w: 900, h: 540, ...SHOTS[name] };

const b1 = ref(null);
const b2 = ref(null);

onMounted(async () => {
	await nextTick();
	const api = b1.value.api();
	if (shot.path) api.navigateTo(shot.path);
	await nextTick();
	if (shot.select?.length) api.setSelection(shot.select);
	if (shot.pair) {
		const api2 = b2.value.api();
		api2.navigateTo('art/backgrounds');
	}
	// let thumbnails decode and the virtual list measure itself
	setTimeout(() => { window.__shotReady = true; }, 600);
});

</script>
<style>
	.stage {
		position: relative;
		overflow: hidden;
	}
	.pair {
		display: flex;
		gap: 12px;
		width: 100%;
		height: 100%;
	}
	.pair > * {
		flex: 1 1 0;
		min-width: 0;
	}
</style>
