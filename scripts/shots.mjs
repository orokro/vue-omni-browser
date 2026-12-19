/*
	shots.mjs
	---------

	Renders the feature screenshots in public/img/shots/ from shots.html.

	Run the dev server first (`npm run dev`), then:
	    npx -y playwright@1 install chromium   (once)
	    BASE=http://localhost:5173/vue-omni-browser/ npm run shots
*/

import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:5173/vue-omni-browser/';
const OUT = new URL('../public/img/shots/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

// name → optional interaction before the picture is taken
const SHOTS = {
	details: null,
	icons: null,
	columns: null,
	tree: async (page) => {
		// open Art, then Sprites, by their chevrons
		for (const name of ['Art', 'Sprites']) {
			const row = page.locator('.vob-tree-row', { has: page.locator(`.vob-tree-name:text-is("${name}")`) }).first();
			await row.locator('.vob-tree-toggle').click();
			await page.waitForTimeout(150);
		}
	},
	list: null,
	search: async (page) => {
		await page.locator('.vob-navbar__search-btn').first().click();
		await page.locator('.vob-navbar__search-input').first().fill('png');
		await page.waitForTimeout(700);   // the deep query is debounced
	},
	light: null,
	pair: async (page) => {
		// a drag in progress: one file from the left browser over a folder on the right
		const from = page.locator('.vob-container :text-is("boss_battle.ogg")').first();
		const to = page.locator('.vob-container :text-is("Backgrounds")').last();
		const a = await from.boundingBox();
		const b = await page.locator('.pair > :nth-child(2) .vob-container').first().boundingBox();
		await page.mouse.move(a.x + 30, a.y + a.height / 2);
		await page.mouse.down();
		await page.mouse.move(a.x + 60, a.y + 20, { steps: 5 });
		await page.mouse.move(b.x + b.width * 0.45, b.y + b.height * 0.55, { steps: 20 });
		await page.waitForTimeout(250);
	},
	context: async (page) => {
		const row = page.locator('.vob-container [data-id="audio/sfx/explosion.wav"], .vob-container :text-is("explosion.wav")').first();
		await row.click();
		await row.click({ button: 'right' });
		await page.waitForTimeout(300);
	},
	rename: async (page) => {
		const row = page.locator('.vob-container :text-is("level_ideas.md")').first();
		await row.click();
		await page.keyboard.press('F2');
		await page.waitForTimeout(150);
		await page.keyboard.press('Control+A');
		await page.keyboard.type('boss_fights');
		await page.waitForTimeout(150);
	},
	typeahead: async (page) => {
		await page.locator('.vob-container :text-is("jump.wav")').first().click();
		await page.keyboard.type('fo');
		await page.waitForTimeout(200);
	},
};

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });

for (const [name, act] of Object.entries(SHOTS)) {
	const shot = name === 'typeahead' ? 'list' : name;
	await page.goto(`${BASE}shots.html?shot=${shot}`);
	await page.waitForFunction(() => window.__shotReady === true);
	if (act) await act(page);
	await page.locator('.stage').screenshot({ path: `${OUT}${name}.png` });
	await page.mouse.up();
	console.log('shot', name);
}

// annotated code cards for the Overview
const CARDS = ['setup', 'items', 'types', 'component', 'controlled', 'dragout', 'translate'];
for (const card of CARDS) {
	await page.goto(`${BASE}annot.html?card=${card}`);
	await page.waitForFunction(() => window.__shotReady === true);
	await page.locator('.card').screenshot({ path: `${OUT}../code_${card}.png` });
	console.log('card', card);
}

await browser.close();
