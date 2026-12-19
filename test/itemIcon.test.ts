import { describe, expect, it } from 'vitest';
import { isIconUrl, itemIcon } from '../src/utils/itemIcon';
import type { VobItem, VobTypeDefinition } from '../src/types';

/**
 * Which icon an item shows.
 *
 * ── A TEST FOR SIX LINES, BECAUSE THEY WERE SIX LINES FOUR TIMES ────────────────────
 * Every content view had its own copy of this rule, and each copy did
 * `typeof def.icon === 'string'` before using it — so an image URL or a component icon was
 * silently discarded and a Material Icons ligature drawn instead. That is the whole of "we
 * never got image thumbnails to work": not a missing feature, four copies of a filter.
 *
 * So the rule lives in one place and is asserted here, including the case the views could not
 * express at all: an icon belonging to the ITEM rather than to its type, which is what a
 * thumbnail is.
 */

const FOLDER: VobTypeDefinition = { slug: 'folder', hasChildren: true };
const FILE: VobTypeDefinition = { slug: 'file' };

function item(over: Partial<VobItem> = {}): VobItem {
	return { id: 'a', type: 'file', name: 'a.wav', parentId: null, ...over };
}

describe('itemIcon', () => {

	it('prefers the item\'s own icon, which is what a thumbnail is', () => {
		const Thumb = { name: 'Thumb' };
		expect(itemIcon(item({ icon: Thumb }), FILE)).toBe(Thumb);
	});

	it('falls back to the type\'s', () => {
		expect(itemIcon(item(), { ...FILE, icon: 'audiotrack' })).toBe('audiotrack');
	});

	it('keeps a non-string type icon instead of discarding it', () => {
		// The bug, stated directly: a URL and a component are both legal `VobIconSpec`s, and
		// both used to be thrown away in favour of a default ligature.
		expect(itemIcon(item(), { ...FILE, icon: './wave.png' })).toBe('./wave.png');
		const Drawn = { name: 'Drawn' };
		expect(itemIcon(item(), { ...FILE, icon: Drawn })).toBe(Drawn);
	});

	it('distinguishes a container from a leaf when nothing says otherwise', () => {
		expect(itemIcon(item({ type: 'folder' }), FOLDER)).toBe('folder');
		expect(itemIcon(item(), FILE)).toBe('insert_drive_file');
	});

	it('still answers for a type it has never heard of', () => {
		// An item whose type is not in the dataSpec is a thing a host can produce by accident.
		// A missing icon is not a reason to render nothing at all.
		expect(itemIcon(item(), undefined)).toBe('insert_drive_file');
	});
});

describe('isIconUrl', () => {

	it('reads web and relative paths as images', () => {
		for (const u of ['https://x.io/a.png', 'http://x/a.png', '/img/a.png', './a.png', '../a.png'])
			expect(isIconUrl(u)).toBe(true);
	});

	it('reads generated thumbnails as images too', () => {
		// The case that used to render its own source text in the icon slot.
		expect(isIconUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
		expect(isIconUrl('data:image/svg+xml;utf8,%3Csvg%3E')).toBe(true);
		expect(isIconUrl('blob:https://site/0f3c-11')).toBe(true);
	});

	it('and an application\'s own protocol', () => {
		expect(isIconUrl('app://thumbs/a.png')).toBe(true);
		expect(isIconUrl('asset://x')).toBe(true);
	});

	it('leaves ligature names alone', () => {
		for (const l of ['folder', 'audiotrack', 'insert_drive_file', 'image'])
			expect(isIconUrl(l)).toBe(false);
	});
});
