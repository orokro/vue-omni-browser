<!--
	LiveDemo.vue
	------------

	The top of the page: a real, working vue-omni-browser over a sample game project,
	beside a little "your app" panel that shows dragging items out of the browser and a
	couple of switches.
-->
<template>
	<div class="live-demo">

		<p class="blurb-top">
			<br><br><br>
			<div>
				This is the real thing, not a video! Click around, then scroll down to learn how to use <code>vue-omni-browser</code>.
			</div>
		</p>

		<div class="demo-row">

			<!-- the browser -->
			<div class="browser-frame" @pointerdown.capture="touched = true">
				<img v-if="!touched" class="try-me" src="/img/try_me_arrow.png" alt="Try me!" />
				<DemoBrowser
					:theme-name="themeName"
					:recursive="recursive"
					instance-id="live-demo"
					@opened="onOpened"
				/>
			</div>

			<!-- "your app" side panel -->
			<div class="side-panel">

				<h3>Your App</h3>

				<div
					class="drop-zone"
					:class="{ 'os-hover': osHover }"
					v-pnp-dropzone="dropZoneOpts"
					@dragover.prevent="osHover = true"
					@dragleave="osHover = false"
					@drop.prevent="onOsDrop"
				>
					<i class="material-icons">move_to_inbox</i>
					<div v-if="!dropped.length">Drag files from the browser on the left and drop them here</div>
					<ul v-else>
						<li v-for="(d, i) in dropped" :key="i">{{ d }}</li>
					</ul>
				</div>

				<div class="opened" v-if="lastOpened">
					Opened: <strong>{{ lastOpened }}</strong>
				</div>

				<h4>Try</h4>
				<label class="switch">
					<input type="checkbox" v-model="recursive" />
					Search sub-folders too
				</label>
				<label class="switch">
					<input type="checkbox" :checked="themeName === 'light'" @change="themeName = $event.target.checked ? 'light' : 'dark'" />
					Light theme
				</label>

				<ul class="tips">
					<li>Double-click folders, or use the arrow keys + Enter</li>
					<li>Type a few letters to jump to a file</li>
					<li><kbd>F2</kbd> renames, <kbd>Del</kbd> deletes</li>
					<li><kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>X</kbd> / <kbd>V</kbd> copy, cut and paste</li>
					<li>Right-click an item, or empty space</li>
					<li>Drag files onto a folder, or onto the breadcrumbs</li>
					<li>Switch views: list, details, icons, tree, Miller columns</li>
				</ul>
			</div>
		</div>

		<p class="blurb-bottom">
			<div>
				Thumbnails, search, keyboard, clipboard, context menus and drag &amp; drop, all over your own data.
			</div>
		</p>
	</div>
</template>
<script setup>

// vue
import { ref } from 'vue';

// the library
import { VOB } from 'vue-omni-browser';

// components
import DemoBrowser from '../demo/DemoBrowser.vue';

// switches
const themeName = ref('dark');

// the "try me" arrow goes away once someone has clicked in the browser
const touched = ref(false);
const recursive = ref(false);

// what has been dropped into "your app", newest first
const dropped = ref([]);

// a native drag from the desktop is over the zone
const osHover = ref(false);
const lastOpened = ref('');

// accept anything a VOB browser drags
const dropZoneOpts = {
	keys: VOB.DRAG.KEYS.ANY,
	onDropped: (dragCtx) => {
		const names = (dragCtx?.selectedItems?.length ? dragCtx.selectedItems : [dragCtx?.item])
			.filter(Boolean)
			.map(i => i.name);
		dropped.value = [...names, ...dropped.value].slice(0, 8);
	},
};


/**
 * Files dropped from the computer's own file manager (a native drag, not a VOB one).
 * Listed too, so the zone does something sensible instead of the browser opening them.
 *
 * @param {DragEvent} e - the native drop
 */
function onOsDrop(e) {
	osHover.value = false;
	const names = [...(e.dataTransfer?.files || [])].map(f => `${f.name} (from your computer)`);
	if (names.length)
		dropped.value = [...names, ...dropped.value].slice(0, 8);
}

// A file dragged in from the desktop and dropped anywhere else on the page would make the
// browser navigate to it (open it in a tab). Swallow those: the drop zone handles its own.
if (typeof window !== 'undefined') {
	window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
	window.addEventListener('drop', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
}


/**
 * A file was opened (double-click / Enter).
 *
 * @param {Object} item - the VobItem
 */
function onOpened(item) {
	if (item.type !== 'folder')
		lastOpened.value = item.name;
}

</script>
<style lang="scss">

	.live-demo {

		max-width: 1300px;
		margin: 0 auto;
		text-align: center;

		// blurbs above & below
		.blurb-top,
		.blurb-bottom {

			margin-left: 10px;
			margin-right: 10px;

			display: flex;
			justify-content: center;
			align-items: center;

			font-size: 1.1rem;
			color: #555;

			div {
				background: white;
				border-radius: 100px;
				padding: 20px 25px;
			}

		}// .blurb-top, .blurb-bottom

		.demo-row {
			display: flex;
			gap: 16px;
			margin: 1rem 10px;
			text-align: left;
			flex-wrap: wrap;
		}

		// the framed browser
		.browser-frame {
			position: relative;
			flex: 1 1 700px;
			min-width: 0;
			height: 580px;
			border-radius: 8px;
			overflow: hidden;
			box-shadow: 0 4px 18px rgba(0, 0, 0, 0.35);
			border: 3px solid white;
			background: #1e1e20;
			font-family: Inter, system-ui, sans-serif;
			font-size: 13px;

			// points down-left, at the file list
			.try-me {
				position: absolute;
				right: 60px;
				top: 150px;
				width: 150px;
				z-index: 5;
				pointer-events: none;
				opacity: 0.95;
			}
		}

		// "your app"
		.side-panel {
			flex: 0 1 300px;
			background: rgba(255, 255, 255, 0.92);
			border-radius: 8px;
			padding: 16px 18px;
			box-shadow: 0 4px 18px rgba(0, 0, 0, 0.2);
			color: #333;

			h3 {
				margin: 0 0 10px;
				color: #e0661a;
				font-weight: bolder;
				font-style: italic;
			}

			h4 {
				margin: 14px 0 6px;
				font-weight: bold;
			}

			.drop-zone {
				border: 2px dashed #e0a070;
				border-radius: 8px;
				min-height: 130px;
				padding: 12px;
				text-align: center;
				color: #a06a40;
				background: #fff7ef;
				transition: background 0.15s, border-color 0.15s;

				i {
					font-size: 36px;
					display: block;
					margin-bottom: 4px;
				}

				ul {
					text-align: left;
					margin: 0;
					padding-left: 18px;
					color: #333;
				}

				// vue-pick-n-plop adds these while a compatible drag is on screen / over the zone
				&.pnp-dropzone-valid {
					border-color: #ff9a4a;
				}
				&.pnp-dropzone-hovered,
				&.os-hover {
					background: #ffe2c6;
					border-color: #ff7a1a;
				}
			}

			.opened {
				margin-top: 8px;
				font-size: 0.9rem;
			}

			.switch {
				display: flex;
				gap: 8px;
				align-items: center;
				cursor: pointer;
				user-select: none;
				margin: 4px 0;
			}

			.tips {
				margin: 12px 0 0;
				padding-left: 18px;
				font-size: 0.85rem;
				color: #555;

				li {
					margin: 3px 0;
				}
			}

			kbd {
				background: #eee;
				border: 1px solid #ccc;
				border-bottom-width: 2px;
				border-radius: 3px;
				padding: 0 4px;
				font-size: 0.8rem;
			}
		}

	}// .live-demo

	@media (max-width: 768px) {
		.live-demo .blurb-top {
			margin-top: 70px;
		}
		.live-demo .browser-frame .try-me {
			display: none;
		}
	}

</style>
