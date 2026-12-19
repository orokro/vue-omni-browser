<!--
	Annot.vue
	---------

	One annotated code card: highlighted code on the left, notes on the right, and a
	red arrow from each note to the end of the line it explains.
-->
<template>
	<div class="card" ref="cardEl">
		<pre class="code"><code><div
			v-for="(html, i) in lines"
			:key="i"
			class="line"
			:ref="(el) => lineEls[i] = el"
		><span v-html="html || '&nbsp;'"></span></div></code></pre>
		<div class="notes" ref="notesEl" :style="{ height: notesHeight + 'px' }">
			<div
				v-for="(n, i) in card.notes"
				:key="i"
				class="note"
				:style="{ top: noteTops[i] + 'px' }"
				:ref="(el) => noteEls[i] = el"
			>{{ n.text }}</div>
		</div>
		<svg class="arrows" :width="size.w" :height="size.h">
			<defs>
				<marker id="head" markerWidth="5" markerHeight="5" refX="3.6" refY="2.5" orient="auto">
					<path d="M0,0 L5,2.5 L0,5 Z" fill="#e8231d"/>
				</marker>
			</defs>
			<polyline
				v-for="(a, i) in arrows"
				:key="i"
				:points="a.points"
				fill="none"
				stroke="#e8231d" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"
				marker-end="url(#head)"
			/>
		</svg>
	</div>
</template>
<script setup>

import { ref, computed, onMounted, nextTick } from 'vue';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/vs.css';
import { CARDS } from './cards.js';

const name = new URLSearchParams(location.search).get('card') || 'setup';
const card = CARDS[name];

// highlight the whole block, then split into lines (spans never cross lines in these snippets)
const lines = computed(() => {
	const html = hljs.highlight(card.code.replace(/\t/g, '    '), { language: card.lang === 'html' ? 'xml' : card.lang }).value;
	return html.split('\n');
});

const cardEl = ref(null);
const notesEl = ref(null);
const lineEls = [];
const noteEls = [];
const noteTops = ref(card.notes.map(() => 0));
const notesHeight = ref(0);
const arrows = ref([]);
const size = ref({ w: 0, h: 0 });

onMounted(async () => {
	await nextTick();
	// note tops are relative to the notes column, not the card (which has padding)
	const box = notesEl.value.getBoundingClientRect();

	// place each note level with its line, pushing down past the previous note
	let floor = 0;
	card.notes.forEach((n, i) => {
		const r = lineEls[n.line].getBoundingClientRect();
		const h = noteEls[i].getBoundingClientRect().height;
		// first text line of the note level with the code line
		const top = Math.max(r.top - box.top + r.height / 2 - 9, floor);
		noteTops.value[i] = top;
		floor = top + h + 4;
	});
	notesHeight.value = floor;
	await nextTick();

	// arrows: from the note's left edge to just past the end of its line's text
	const b2 = cardEl.value.getBoundingClientRect();
	size.value = { w: b2.width, h: b2.height };
	// arrows: left from the note, down/up a lane to the right of ALL the code, then left along
	// the target line to just past its text. Every segment runs through whitespace, so an arrow
	// never crosses another line of code even when its note sits a little below its line.
	const lineRights = lineEls.map((el) => el.firstElementChild.getBoundingClientRect().right - b2.left);
	const lane = Math.max(...lineRights) + 46;
	arrows.value = card.notes.map((n, i) => {
		const lineText = lineEls[n.line].firstElementChild.getBoundingClientRect();
		const note = noteEls[i].getBoundingClientRect();
		const lineY = lineText.top - b2.top + lineText.height / 2;
		const noteY = note.top - b2.top + Math.min(note.height / 2, 9);
		const x1 = note.left - b2.left - 14;
		const xEnd = lineText.right - b2.left + 22;
		const pts = Math.abs(noteY - lineY) < 3
			? [[x1, lineY], [xEnd, lineY]]
			: [[x1, noteY], [lane, noteY], [lane, lineY], [xEnd, lineY]];
		return { points: pts.map(p => p.join(',')).join(' ') };
	});
	await nextTick();
	window.__shotReady = true;
});

</script>
<style>
	.card {
		position: relative;
		display: flex;
		gap: 0;
		padding: 14px 18px;
		width: max-content;
		background: #fff;
	}
	.code {
		margin: 0;
		font: 15px/1.55 'DejaVu Sans Mono', Consolas, monospace;
		color: #111;
		background: none;
	}
	.line {
		width: max-content;
		white-space: pre;
	}
	.notes {
		position: relative;
		width: 470px;
		margin-left: 150px;
		font: 14px/1.3 Arial, Helvetica, sans-serif;
		color: #111;
	}
	.note {
		position: absolute;
		left: 0;
		width: 100%;
	}
	.arrows {
		position: absolute;
		inset: 0;
		pointer-events: none;
		overflow: visible;
	}
</style>
