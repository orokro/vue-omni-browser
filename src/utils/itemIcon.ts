import type { VobIconSpec, VobItem, VobTypeDefinition } from '../types';

/**
 * Which icon an item shows.
 *
 * ── ONE RESOLVER, BECAUSE THERE WERE FOUR ───────────────────────────────────────────
 * Every content view had its own copy of this, and all four were the same six lines: read the
 * type definition, use its icon IF it happened to be a string, otherwise fall back to a
 * folder or a page. Four copies of a rule is four places for it to drift, and the `typeof`
 * check in each of them is why an image URL or a component icon never rendered anywhere — the
 * views took a `string` and put it straight into a Material Icons ligature span.
 *
 * ── THE ORDER IS ITEM, THEN TYPE, THEN A SENSIBLE DEFAULT ───────────────────────────
 * Most specific first. A type icon says "this is a palette"; an item icon says "this is THAT
 * palette", which is what a thumbnail is. @see VobItem.icon.
 */
export function itemIcon(
	item: VobItem, def: VobTypeDefinition | undefined,
): VobIconSpec {
	if (item.icon !== undefined) return item.icon;
	if (def?.icon !== undefined) return def.icon;
	// The last resort is a ligature, so a host that has not enabled Material Icons gets
	// nothing drawn rather than the word "folder" in a box. @see VobIcon.
	return def?.hasChildren ? 'folder' : 'insert_drive_file';
}

/**
 * Whether a string icon is an image address rather than a Material Icons ligature.
 *
 * ── WHY THIS IS NOT A LIST OF PREFIXES ANY MORE ─────────────────────────────────────
 * The first version recognised `http://`, `https://`, `/`, `./` and `../`, and every other
 * string was drawn as a ligature. So a generated thumbnail (`data:image/png;base64,…`), an
 * object URL (`blob:…`) and an Electron custom protocol (`app://`, `asset://`) all rendered
 * as their own source text in the icon slot — a thumbnail feature that worked only for
 * thumbnails that happened to live on a web server.
 *
 * A ligature is a bare name (`folder`, `audiotrack`), so it never contains a `:` or a `/`.
 * Anything with a scheme, or that starts like a path, is an address.
 */
export function isIconUrl(icon: string): boolean {
	return icon.startsWith('data:')
		|| icon.startsWith('blob:')
		|| icon.includes('://')
		|| icon.startsWith('/')
		|| icon.startsWith('./')
		|| icon.startsWith('../');
}
