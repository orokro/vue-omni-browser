/*
	shots.js
	--------

	Entry for shots.html: renders one vue-omni-browser state per `?shot=` so
	scripts/shots.mjs can screenshot it. Not part of the site build.
*/

import { createApp } from 'vue';
import PNP from 'vue-pick-n-plop';
import 'vue-pick-n-plop/style.css';
import 'vue-omni-browser/style.css';
import '../assets/main.css';
import Shots from './Shots.vue';

createApp(Shots).use(PNP).mount('#app');
