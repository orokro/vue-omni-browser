/*
	sampleData.js
	-------------

	A believable little project for the live demo and the screenshots: folders of art,
	audio, docs and code, with real-looking sizes and dates, and generated SVG thumbnails
	for the images so the icon view has something to show off.
*/

import { VOB } from 'vue-omni-browser';

// a fixed "now" so screenshots are reproducible
const NOW = new Date('2026-12-18T15:30:00').getTime();
const DAY = 86400000;

/**
 * Builds a small SVG "photo" as a data URI.
 *
 * @param {number} seed - picks the palette and shapes
 * @returns {string} data URI
 */
function thumb(seed) {

	const palettes = [
		['#ff9a3c', '#ff5e62', '#3a1c71'],
		['#43cea2', '#185a9d', '#0b2a4a'],
		['#f7971e', '#ffd200', '#5b3a00'],
		['#c471f5', '#fa71cd', '#2a1240'],
		['#00c9ff', '#92fe9d', '#0d3b2e'],
		['#ff6a88', '#ff99ac', '#4a1020'],
		['#4facfe', '#00f2fe', '#062a44'],
		['#f6d365', '#fda085', '#4b2312'],
	];
	const [a, b, d] = palettes[seed % palettes.length];
	const sun = 20 + (seed * 17) % 60;
	const hill = 55 + (seed * 13) % 20;

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 75">
		<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
			<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>
		</linearGradient></defs>
		<rect width="100" height="75" fill="url(#g)"/>
		<circle cx="${sun}" cy="22" r="9" fill="#fff" opacity=".85"/>
		<path d="M0 ${hill} Q 25 ${hill - 18} 50 ${hill} T 100 ${hill - 6} V75 H0Z" fill="${d}" opacity=".9"/>
		<path d="M0 ${hill + 8} Q 30 ${hill - 4} 60 ${hill + 6} T 100 ${hill + 2} V75 H0Z" fill="${d}"/>
	</svg>`;

	return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg.replace(/\s+/g, ' '));
}

/**
 * Formats a byte count for the details view.
 *
 * @param {number} n - bytes
 * @returns {string}
 */
function bytes(n) {
	if (n < 1024) return n + ' B';
	if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
	return (n / 1024 / 1024).toFixed(1) + ' MB';
}

let seq = 0;

/**
 * One item, with size and modified date filled in deterministically.
 */
function item(id, type, name, parentId, extra = {}) {
	seq++;
	const size = type === 'folder' ? 0 : (seq * 7919 * 131) % (type === 'audio' || type === 'video' ? 48_000_000 : 2_400_000) + 900;
	return {
		id, type, name, parentId,
		size,
		sizeLabel: type === 'folder' ? '' : bytes(size),
		modified: NOW - ((seq * 37) % 120) * DAY - (seq * 3_600_000) % DAY,
		...extra,
	};
}

/** The project tree, flat. */
export function buildSampleData() {

	seq = 0;
	const items = [];
	const folder = (id, name, parent = null) => items.push(item(id, 'folder', name, parent));

	folder('art', 'Art');
	folder('art/backgrounds', 'Backgrounds', 'art');
	folder('art/sprites', 'Sprites', 'art');
	folder('art/ui', 'UI', 'art');
	folder('audio', 'Audio');
	folder('audio/music', 'Music', 'audio');
	folder('audio/sfx', 'SFX', 'audio');
	folder('docs', 'Docs');
	folder('scripts', 'Scripts');
	folder('video', 'Video');

	const images = [
		['art/backgrounds', ['sunset_valley.png', 'ocean_cliffs.png', 'neon_city.png', 'desert_dunes.png', 'forest_morning.png', 'aurora.png']],
		['art/sprites', ['hero_idle.png', 'hero_run.png', 'slime.png', 'coin.png', 'chest_open.png']],
		['art/ui', ['button_play.png', 'panel_frame.png', 'icon_heart.png', 'cursor.png']],
		['art', ['cover_art.png', 'logo_draft.png']],
	];
	let s = 0;
	for (const [parent, names] of images)
		for (const name of names)
			items.push(item(`${parent}/${name}`, 'image', name, parent, { icon: thumb(s++) }));

	for (const name of ['main_theme.ogg', 'boss_battle.ogg', 'credits.ogg', 'menu_loop.ogg'])
		items.push(item(`audio/music/${name}`, 'audio', name, 'audio/music'));
	for (const name of ['jump.wav', 'coin.wav', 'hit.wav', 'explosion.wav', 'door_open.wav', 'footstep_01.wav', 'footstep_02.wav'])
		items.push(item(`audio/sfx/${name}`, 'audio', name, 'audio/sfx'));

	for (const name of ['design_doc.md', 'level_ideas.md', 'credits.txt', 'changelog.md'])
		items.push(item(`docs/${name}`, 'doc', name, 'docs'));

	for (const name of ['player.js', 'enemy_ai.js', 'save_system.js', 'shaders.glsl', 'config.json'])
		items.push(item(`scripts/${name}`, 'code', name, 'scripts'));

	for (const name of ['trailer.mp4', 'intro_cutscene.mp4'])
		items.push(item(`video/${name}`, 'video', name, 'video'));

	items.push(item('readme.md', 'doc', 'README.md', null));
	items.push(item('project.json', 'code', 'project.json', null));

	return items;
}

/** Details-view columns shared by every file type. */
const META = [
	{ columnName: 'Size', get: (i) => i.sizeLabel },
	{ columnName: 'Modified', get: (i) => new Date(i.modified).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) },
];

/** The item types. */
export const sampleDataSpec = {
	types: [
		{ slug: 'folder', label: 'Folder',   icon: 'folder',      hasChildren: true, metaKeys: META },
		{ slug: 'image',  label: 'Image',    icon: 'image',       metaKeys: META },
		{ slug: 'audio',  label: 'Audio',    icon: 'audiotrack',  metaKeys: META },
		{ slug: 'video',  label: 'Video',    icon: 'movie',       metaKeys: META },
		{ slug: 'doc',    label: 'Document', icon: 'description', metaKeys: META },
		{ slug: 'code',   label: 'Code',     icon: 'code',        metaKeys: META },
	],
};

/** The orange theme the site uses for its browsers. */
export const siteTheme = {
	baseTheme: 'dark',
	accentColor: '#ff7a1a',
	accentColorHover: '#ff9a4a',
	selectionColor: 'rgba(255, 122, 26, 0.28)',
	selectionBorderColor: '#ff7a1a',
	rowColorSelected: 'rgba(255, 122, 26, 0.28)',
};

/** Default rows for the demo browsers. */
export const demoRows = [
	{ type: VOB.ROWS.NAV_BAR, buttons: [VOB.BUTTONS.BACK, VOB.BUTTONS.FORWARD, VOB.BUTTONS.UP, VOB.SEPARATOR, VOB.BUTTONS.REFRESH] },
	{
		type: VOB.ROWS.BUTTONS_BAR,
		buttons: [VOB.BUTTONS.NEW_FOLDER, VOB.SEPARATOR, VOB.BUTTONS.CUT, VOB.BUTTONS.COPY, VOB.BUTTONS.PASTE, VOB.SEPARATOR, VOB.BUTTONS.RENAME, VOB.BUTTONS.DELETE],
		viewModeSettings: { availableViewModes: Object.values(VOB.VIEW_MODES), defaultViewMode: VOB.VIEW_MODES.DETAILS },
		filterSettings: { availableFilters: ['image', 'audio', 'video', 'doc', 'code'], defaultFilter: null },
	},
	{ type: VOB.ROWS.CONTENT },
	{ type: VOB.ROWS.STATUS_BAR },
];
