/*
	annot.js
	--------

	Entry for annot.html: renders one annotated code card per `?card=` (code on the left,
	notes on the right, red arrows between them), in the style of the vue-win-mgr homepage,
	so scripts/shots.mjs can screenshot it. Not part of the site build.
*/

import { createApp } from 'vue';
import Annot from './Annot.vue';

createApp(Annot).mount('#app');
