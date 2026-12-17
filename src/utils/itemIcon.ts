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
