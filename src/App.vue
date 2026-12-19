<!--
	App.vue
	-------

	Main base component for the site/app.
-->
<template>

	<!-- the live demo: a real vue-omni-browser, not a video -->
	<a id="demo"/>
	<br><br><br><br>
	<LiveDemo />

	<!-- overview -->
	<a id="overview"/>
	<SectionHeader>Overview</SectionHeader>
	<br><br>
	<div class="overview-box">

		<div align="center">
			<img class="logo" src="/img/VOB_logo.png" alt="vue-omni-browser logo" width="220px"/>
		</div>

		<h2>vue-omni-browser In a Nutshell:</h2>
		<br>
		<p>
			<code>vue-omni-browser</code> (VOB) is an Explorer / Finder-style file browser for Vue 3 that
			<em>never touches a file system</em>. You hand it your own items &mdash; files, assets, records,
			nodes, anything with a parent &mdash; and it gives you list, details, icon, Miller column and tree views,
			breadcrumbs, search, keyboard navigation, rename, clipboard, context menus and drag &amp; drop over them.
			Every edit can go through your own callbacks, so it can sit on top of an in-memory project, a database,
			an IPC bridge or a real disk.
		</p>
		<br>
		<p>
			It grew up inside two real apps (NodeShop's asset &amp; library browsers, and Noodle's), so the boring
			but important parts are there: thousands of items, keyboard-only use, several browsers on one screen,
			and hosts that own their own data.
		</p>

		<br><br>
		<p>First, install it alongside <code>vue-pick-n-plop</code> (it does the dragging) and set them up once:</p>
		<br>
		<img src="/img/code_setup.png" width="100%" class="code-screen" style="max-width: 860px;"/>

		<br><br><br><br>
		<p>Then describe your data. Items are plain objects with an id, a type, a name and a parent:</p>
		<br>
		<img src="/img/code_items.png" width="100%" class="code-screen" style="max-width: 1100px;"/>

		<br><br><br><br>
		<p>Tell it about your types &mdash; which ones are folders, their icons, and any extra columns:</p>
		<br>
		<img src="/img/code_types.png" width="100%" class="code-screen" style="max-width: 1100px;"/>

		<br><br><br><br>
		<p>Now put it all together! The <code>&lt;VueOmniBrowser&gt;</code> component in a template:</p>
		<br>
		<img src="/img/code_component.png" width="100%" class="code-screen" style="max-width: 1000px;"/>

		<br><br><br><br>
		<p>
			That's a working browser. Out of the box it edits its own copy of your data and tells you with events.
			When your app owns the data, give it callbacks instead:
		</p>
		<br>
		<img src="/img/code_controlled.png" width="100%" class="code-screen" style="max-width: 1050px;"/>

		<br><br><br><br>
		<p>
			Because VOB's drags are <code>vue-pick-n-plop</code> drags, the rest of your app can accept them
			(try it in the demo at the top of the page):
		</p>
		<br>
		<img src="/img/code_dragout.png" width="100%" class="code-screen" style="max-width: 960px;"/>

		<br><br><br><br>
		<p>
			And every string it shows can be translated, with the same key the rest of the family uses:
		</p>
		<br>
		<img src="/img/code_translate.png" width="100%" class="code-screen" style="max-width: 900px;"/>

		<br><br>
		<p>
			That's the gist! There's a lot more &mdash; on-demand folder loading, path handlers, custom bars,
			custom dialogs, ~30 theme keys &mdash; all in the docs below.
		</p>
	</div>

	<!-- what it does, with real screenshots -->
	<a id="features"/>
	<SectionHeader>Features</SectionHeader>
	<br><br>
	<FeatureGrid />

	<!-- install & links -->
	<a id="get"/>
	<SectionHeader>Get</SectionHeader>
	<br><br>
	<div class="get-box">

		<h2>Install in your Project:</h2>

		<br><br>
		<h3>With NPM:</h3>
		<pre class="code">npm install vue-omni-browser vue-pick-n-plop</pre>
		Then...
		<pre class="code">import { VueOmniBrowser, VOB } from 'vue-omni-browser';
import 'vue-omni-browser/style.css';</pre>
		Or get everything you might want:
		<pre class="code">
import {
	VueOmniBrowser,
	VOB,
	T_KEY,
	VOB_API_KEY,
	VOB_SELECTION_KEY,
	VOB_NAVIGATION_KEY,
} from 'vue-omni-browser';
		</pre>

		<br><br>
		<h2>Check out vue-omni-browser over here:</h2>
		<div class="row">

			<div class="box">
				<div>
					Find it on
					<a href="https://www.npmjs.com/package/vue-omni-browser" target="_blank">NPM:</a>
				</div>
				<a href="https://www.npmjs.com/package/vue-omni-browser" target="_blank">
					<img class="site-logo" src="/img/npm_logo.png" alt="NPM Logo" height="70px"/>
				</a>
			</div>

			<div class="box">
				<div>
					Find it on
					<a href="https://github.com/orokro/vue-omni-browser" target="_blank">GitHub:</a>
				</div>
				<a href="https://github.com/orokro/vue-omni-browser" target="_blank">
					<img class="site-logo" src="/img/github_logo.png" alt="GitHub Logo" height="100px"/>
				</a>
			</div>

		</div>

		<br><br>
		<h2>Works great with:</h2>
		<ul class="family">
			<li><a href="https://orokro.github.io/Vue-Window-Manager/" target="_blank">vue-win-mgr</a> &mdash; Blender-style docking windows</li>
			<li><a href="https://orokro.github.io/vue-pick-n-plop/" target="_blank">vue-pick-n-plop</a> &mdash; the drag &amp; drop VOB is built on</li>
			<li><a href="https://github.com/orokro/vue3-node-widgets" target="_blank">vue3-node-widgets</a> &mdash; node-graph editors</li>
		</ul>

	</div>

	<!-- markdown parsed & rendered from the readme -->
	<a id="docs"/>
	<SectionHeader>Docs</SectionHeader>
	<br><br>
	<TheDocs />

	<!-- bar along the top w/ links and whatnot -->
	<Header/>

	<!-- vue-pick-n-plop's drag layer, outside everything so drags can cross the page -->
	<PNPDragLayer :z-index="9999" />

	<br><br>
	<br><br>
	<div class="copy-right">&copy; Greg Miller / Orokro, 2026</div>
	<br><br>
</template>
<script setup>

// components
import Header from './components/Header.vue';
import TheDocs from './components/TheDocs.vue';
import SectionHeader from './components/SectionHeader.vue';
import LiveDemo from './components/LiveDemo.vue';
import FeatureGrid from './components/FeatureGrid.vue';

</script>

<style lang="scss">

	header {
		line-height: 1.5;
	}

	.logo {
		display: block;
		margin: 0 auto 2rem;
	}

	// add gradient & tiled images to main page background
	body {

		overflow-x: clip;

		// use pseudo element to add a vertical gradient that doesn't scroll with content
		&::before {

			// required content to make pseudo element work
			content: "";

			// fill screen
			position: fixed;
			inset: 0px 0px 0px 0px;
			width: 100vw;
			height: 100vh;

			// warm sunset gradient
			background: linear-gradient(#ffd9a6, #ff9b54 55%, #a2452e);

			// always on bottom, no interaction
			z-index: -1;
			pointer-events: none;
		}

		// use another pseudo element to add a tiled background image
		// that doesn't scroll with content
		&::after {

			// required content to make pseudo element work
			content: "";
			opacity: 0.28;

			// fill screen
			position: fixed;
			inset: 0px 0px 0px 0px;
			height: 100vh;

			// tiled background image over the screen (files & folders)
			background-image: url('/img/bg_tiles.png');
			background-size: 600px;
			background-repeat: repeat;
			background-position: center;
			mix-blend-mode: multiply;

			// always on bottom, no interaction
			z-index: -1;
			pointer-events: none;

		}// &::after

	}// body

	.get-box {

		background: white;

		max-width: 1200px;
		margin: 0 auto;
		padding: 20px;

		overflow-x: clip;

		.code {
			background: #2a2422;
			color: #ffd9b0;
			border-radius: 6px;
		}

		.row {
			display: flex;
			justify-content: space-between;
			flex-wrap: wrap;
			gap: 20px;

			.box {
				flex: 1 1 calc(50% - 20px);
				background: #fdf1e6;
				border-radius: 10px;
				padding: 20px;
				text-align: center;

				// Center content inside the box
				display: flex;
				flex-direction: column;
				align-items: center;
				justify-content: center;
				text-align: center;

				.site-logo {
					margin-top: 20px;
				}

			}// .box

		}// .row

		.family {
			margin-top: 10px;
			font-size: 1.1rem;
			line-height: 1.9;
		}

	}// .get-box

	// the overview section
	.overview-box {

		background: white;

		max-width: 1200px;
		margin: 0 auto;
		padding: 20px;

		overflow-x: clip;

		// slightly bigger
		font-size: 1.2rem;

		.code-screen {
			box-sizing: content-box;
			border-left: 3px solid #ff7a1a;
			margin-left: 30px;
		}

	}// .overview-box

	.copy-right {
		text-align: center;
		color: white;
	}

</style>
