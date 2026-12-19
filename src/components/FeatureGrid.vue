<!--
	FeatureGrid.vue
	---------------

	The Features section: a screenshot of each thing the browser does, with a short
	explanation. Screenshots are rendered from the real library by scripts/shots.mjs.
-->
<template>
	<div class="feature-box">
		<div
			v-for="f in FEATURES"
			:key="f.img"
			class="feature"
			:class="{ wide: f.wide }"
		>
			<img :src="`${base}img/shots/${f.img}.png`" :alt="f.title" loading="lazy" />
			<h3>{{ f.title }}</h3>
			<p v-html="f.text"></p>
		</div>
	</div>
</template>
<script setup>

// public assets need the site's base path when built from a string
const base = import.meta.env.BASE_URL;

const FEATURES = [
	{
		img: 'details',
		title: 'Five views, one browser',
		text: 'Details with your own columns, list, icons, Miller columns and tree. Switch from the toolbar or bind <code>v-model:viewMode</code>.',
	},
	{
		img: 'icons',
		title: 'Thumbnails',
		text: 'Any item can bring its own icon: a URL, a <code>data:</code> or <code>blob:</code> URI, or a whole Vue component. Types fall back to Material Icons.',
	},
	{
		img: 'columns',
		title: 'Miller columns',
		text: 'The Finder-style column view: every folder on the path gets its own column, so you never lose your place.',
	},
	{
		img: 'tree',
		title: 'Tree view',
		text: 'Expand folders in place. The same selection, keyboard and drag rules as every other view.',
	},
	{
		img: 'search',
		title: 'Search, deep or shallow',
		text: 'Filter the folder you are in, or everything below it, with results labelled by folder. Big trees are capped and debounced, or hand the search to your own back end with <code>searchLoader</code>.',
	},
	{
		img: 'context',
		title: 'Context menus',
		text: 'Sensible defaults for items and for empty space, and your own entries, icons and components per type.',
	},
	{
		img: 'rename',
		title: 'Inline rename & New Folder',
		text: '<kbd>F2</kbd> to rename in place, with your own name rules. New Folder opens its own rename box, even when your callback creates the folder.',
	},
	{
		img: 'typeahead',
		title: 'Keyboard first',
		text: 'Arrows, <kbd>Shift</kbd> to extend, Page Up/Down, Home/End, Enter, Delete, Ctrl+C/X/V, and type-ahead: type <em>fo</em> and you are on <em>footstep_01.wav</em>.',
	},
	{
		img: 'pair',
		title: 'Drag & drop, everywhere',
		text: 'Move files between folders and between browsers, drop them on breadcrumbs, drag them out into your app, or drop your app\'s things in. Built on <a href="https://github.com/orokro/vue-pick-n-plop" target="_blank">vue-pick-n-plop</a>.',
		wide: true,
	},
	{
		img: 'light',
		title: 'Themes',
		text: 'Light, dark, or any of ~30 theme keys and raw CSS variables. VOB never styles anything outside its own box.',
	},
	{
		img: 'list',
		title: 'Fast with thousands of files',
		text: 'The list view is virtualised: a folder of 11,000 items opens in about a third of a second. Load big sources one folder at a time with <code>dataLoader</code>.',
	},
];

</script>
<style lang="scss">

	.feature-box {

		background: white;
		max-width: 1200px;
		margin: 0 auto;
		padding: 30px 20px;
		overflow-x: clip;

		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 40px 30px;

		.feature {

			&.wide {
				grid-column: 1 / -1;
			}

			img {
				width: 100%;
				height: auto;
				border-radius: 6px;
				box-shadow: 0 3px 12px rgba(0, 0, 0, 0.25);
				border-left: 3px solid #ff7a1a;
			}

			h3 {
				margin: 12px 0 4px;
				font-size: 1.3rem;
				font-weight: bolder;
				color: #e0661a;
			}

			p {
				font-size: 1.05rem;
				color: #333;
			}

			kbd {
				background: #eee;
				border: 1px solid #ccc;
				border-bottom-width: 2px;
				border-radius: 3px;
				padding: 0 4px;
				font-size: 0.85rem;
			}
		}

	}// .feature-box

	@media (max-width: 800px) {
		.feature-box {
			grid-template-columns: minmax(0, 1fr);
		}
	}

</style>
