/**
 * @file utils/treeUtils.ts
 * @description Pure functions for converting hierarchical item trees into a flat
 * registry Map, and for building the flat list needed by the Tree view.
 */

import type { VobItem, VobHierarchicalItemInput, VobFlatItemInput } from '../types';
import { validateItemId, findDuplicateIds } from './idUtils';

// ----------------------------------------------------------------
// Hierarchical → Flat Registry
// ----------------------------------------------------------------

/**
 * Recursively walks a nested item tree and accumulates a flat Map<id, VobItem>.
 * Children arrays are stripped from the output; parentage is encoded via `parentId`.
 *
 * Invalid items (missing id) are skipped with a console.warn.
 * Duplicate IDs: the first occurrence is kept; subsequent duplicates are skipped.
 *
 * @param items - The array to flatten (may be nested).
 * @param parentId - The parent ID for this level (null at root).
 * @param acc - The accumulator Map (mutated in-place for performance).
 * @param indexOffset - Running item index used for warning messages.
 * @returns The same `acc` Map with all valid items added.
 */
export function flattenHierarchy(
	items: VobHierarchicalItemInput[],
	parentId: string | null,
	acc: Map<string, VobItem>,
	indexOffset: number = 0,
): Map<string, VobItem> {
	for (let i = 0; i < items.length; i++) {
		const raw = items[i] as Record<string, unknown>;
		const globalIndex = indexOffset + i;

		if (!validateItemId(raw, globalIndex)) continue;

		const id = raw.id as string;
		if (acc.has(id)) {
			console.warn(
				`[VueOmniBrowser] Duplicate ID "${id}" encountered during hierarchical ingest. ` +
				`The first occurrence is kept; this one is skipped.`,
				raw,
			);
			continue;
		}

		// Strip children from the stored item — parentage is tracked via parentId.
		const { children, ...rest } = raw as VobHierarchicalItemInput;
		acc.set(id, { ...(rest as VobItem), parentId });

		if (Array.isArray(children) && children.length > 0) {
			flattenHierarchy(children, id, acc, globalIndex + 1);
		}
	}

	return acc;
}

// ----------------------------------------------------------------
// Flat input → Flat Registry
// ----------------------------------------------------------------

/**
 * Ingests a pre-flattened item array (DATA_MODE.FLAT) into the registry Map.
 * Validates IDs and warns about duplicates.
 *
 * @param items - Raw flat items from the :data prop.
 * @returns A new Map<id, VobItem>.
 */
export function ingestFlatItems(items: VobFlatItemInput[]): Map<string, VobItem> {
	const acc = new Map<string, VobItem>();

	// Validate all IDs up front for a complete duplicate report.
	const allIds = items
		.filter((item, i) => validateItemId(item as unknown as Record<string, unknown>, i))
		.map((item) => item.id);
	const duplicates = findDuplicateIds(allIds);

	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (!item.id || duplicates.has(item.id) && acc.has(item.id)) continue;
		acc.set(item.id, item as VobItem);
	}

	return acc;
}

// ----------------------------------------------------------------
// Tree view "visible flat list" computation
// ----------------------------------------------------------------

/** A single entry in the pre-computed flat list used by the tree view renderer. */
export interface TreeViewRow {
	item: VobItem;
	/** Nesting depth (0 = root). Used to calculate indent. */
	depth: number;
	/** Whether this row's children are currently expanded. */
	isExpanded: boolean;
	/** Whether this item can have children (from VobTypeDefinition.hasChildren). */
	hasChildren: boolean;
}

/**
 * Builds a flat, ordered array of TreeViewRow entries by performing a pre-order
 * traversal of the visible hierarchy.
 *
 * Only items whose ancestors are all expanded are included. This is the list that
 * the tree view renders — no virtualization is applied here; that is the
 * view's responsibility.
 *
 * @param registry - The full flat item registry.
 * @param expandedIds - Set of item IDs that are currently expanded.
 * @param hasChildrenSet - Set of type slugs where hasChildren === true.
 * @param rootIds - Ordered IDs of root-level items.
 * @returns Ordered array of rows ready for rendering.
 */
export function buildTreeRows(
	registry: Map<string, VobItem>,
	expandedIds: Set<string>,
	hasChildrenSet: Set<string>,
	rootIds: string[],
): TreeViewRow[] {
	const rows: TreeViewRow[] = [];

	function walk(ids: string[], depth: number): void {
		for (const id of ids) {
			const item = registry.get(id);
			if (!item) continue;

			const hasChildren = hasChildrenSet.has(item.type);
			const isExpanded = expandedIds.has(id);

			rows.push({ item, depth, isExpanded, hasChildren });

			if (hasChildren && isExpanded) {
				// Collect and walk children in order (children are stored in insertion order)
				const childIds = [...registry.values()]
					.filter((child) => child.parentId === id)
					.map((child) => child.id);
				walk(childIds, depth + 1);
			}
		}
	}

	walk(rootIds, 0);
	return rows;
}

// ----------------------------------------------------------------
// Root ID extraction
// ----------------------------------------------------------------

/**
 * Returns an array of IDs for all root-level items (parentId === null),
 * in insertion order.
 *
 * @param registry - The flat item registry.
 */
export function extractRootIds(registry: Map<string, VobItem>): string[] {
	const roots: string[] = [];
	for (const [id, item] of registry) {
		if (item.parentId === null) roots.push(id);
	}
	return roots;
}

/**
 * Returns an array of child IDs for the given parent, in insertion order.
 *
 * @param parentId - The parent item ID, or null for root-level items.
 * @param registry - The flat item registry.
 */
export function getChildIds(parentId: string | null, registry: Map<string, VobItem>): string[] {
	const children: string[] = [];
	for (const [id, item] of registry) {
		if (item.parentId === parentId) children.push(id);
	}
	return children;
}

/**
 * Every id beneath a parent, at any depth, in breadth-first order.
 *
 * ── WHAT A RECURSIVE SEARCH IS, ONCE THE ROWS ARE IN HAND ───────────────────────────
 * "Search here and below" is one question about the registry and this is it. Breadth-first
 * rather than depth-first because the answer is a LIST somebody reads: the nearest matches
 * come first, which is both what you expect and what makes the common case — the file is in
 * this folder or the next one down — look like it found it immediately.
 *
 * ── AND IT CANNOT BE WRITTEN AS A FILTER ON `parentId` ──────────────────────────────
 * A flat registry has no path, only a parent, so "is this under that" is a walk. Done from
 * the top down rather than by climbing from each item, which is the same work in the other
 * direction and visits every ancestor chain once per leaf.
 *
 * ── ONE PASS TO INDEX, THEN A WALK — AND THE FIRST VERSION DID NOT ──────────────────
 * `getChildIds` SCANS THE WHOLE REGISTRY. Calling it per node, which is the obvious way to
 * write this, is a full scan per item: quadratic, and quadratic inside a `computed` that
 * re-runs on every keystroke in up to four places at once. Measured on a flat Map: 210 items
 * 19ms, 4,000 items 257ms, 9,000 items 1,008ms — and an SFZ import alone brings in four
 * hundred recordings, so a real project reaches those numbers without trying. Greg found it
 * the way anybody would: *"just crashes when I try to use it, freeze the app."*
 *
 * So the children are indexed once and the walk reads the index. The whole thing is O(n) in
 * the registry, and the same 9,000 items take under a millisecond.
 *
 * `seen` is not defensive tidiness: a registry is built from host data, and a cycle in it
 * would hang the browser rather than draw a wrong list. Nothing in the engine creates one,
 * and nothing in the engine is the only thing that writes to a registry.
 *
 * @param parentId - the folder to search under, or null for the whole registry.
 */
export function getDescendantIds(
	parentId: string | null, registry: Map<string, VobItem>,
): string[] {
	// Insertion order is preserved per parent, which is what keeps a deep list in the same
	// order a shallow one would have been in.
	const byParent = new Map<string | null, string[]>();
	for (const [id, item] of registry) {
		const kin = byParent.get(item.parentId);
		if (kin) kin.push(id); else byParent.set(item.parentId, [id]);
	}

	const out: string[] = [];
	const seen = new Set<string>();
	let level = byParent.get(parentId) ?? [];

	while (level.length > 0) {
		const next: string[] = [];
		for (const id of level) {
			if (seen.has(id)) continue;
			seen.add(id);
			out.push(id);
			const kin = byParent.get(id);
			if (kin) next.push(...kin);
		}
		level = next;
	}
	return out;
}

// ----------------------------------------------------------------
// Lazy loading — one folder's children at a time
// ----------------------------------------------------------------

/**
 * Replaces one folder's children in the registry, leaving everything else alone.
 *
 * ── WHY MERGE RATHER THAN REBUILD ───────────────────────────────────────────────
 * `ingestFlatItems` builds the whole registry from the whole dataset, which is right when
 * `:data` IS the whole dataset. A `dataLoader` answers for one folder at a time, and the
 * folders above it have to stay — they are the breadcrumb, the Up button and, in column
 * view, the columns to the left. Rebuilding from one folder's reply would navigate the user
 * to a tree with no ancestors in it.
 *
 * ── A CHILD THAT WENT TAKES ITS SUBTREE ─────────────────────────────────────────
 * A folder deleted on disk between two listings must not leave its loaded contents behind,
 * reachable by a stale path. A folder still in the listing keeps its loaded children, because
 * re-listing a parent says nothing about what is under its children and discarding them would
 * make every Up-then-down round trip a reload.
 *
 * @param parentId the folder being listed; null for the roots
 * @returns a NEW map — the engine's registry is a `shallowRef` and swaps wholesale
 */
export function mergeChildren(
	registry: Map<string, VobItem>,
	parentId: string | null,
	items: VobFlatItemInput[],
): Map<string, VobItem> {
	const next = new Map(registry);
	const arriving = new Set(items.map((item) => item.id));

	for (const id of getChildIds(parentId, next)) {
		if (arriving.has(id)) continue;
		forget(next, id);
	}
	for (const item of ingestFlatItems(items)) next.set(item[0], item[1]);
	return next;
}

/**
 * Add items to the registry without taking anything out of it.
 *
 * ── THE OPPOSITE RULE TO `mergeChildren`, FOR THE OPPOSITE QUESTION ─────────────────
 * A listing is told what a folder contains, so a child that did not arrive is a child that is
 * gone and `mergeChildren` removes it. A SEARCH is told what matched. It says nothing at all
 * about what did not, and a folder it did not mention is not a folder that has been emptied.
 * Treating one like the other would delete most of the registry on the first keystroke.
 *
 * So: an arriving item replaces its own row if it is already there, and everything else is
 * left exactly as it was. That is also what makes a grafted folder honest — it is NOT marked
 * loaded by `useDataLoader`, so opening it still lists it properly. What a search put in the
 * registry is a partial view of that folder, and the next thing to ask is the loader.
 *
 * ── AN ORPHAN IS REPORTED RATHER THAN DROPPED ───────────────────────────────────────
 * The registry is parent-linked: there are no paths in it, so an item whose `parentId` is
 * neither already present nor arriving in the same batch is attached to nothing. No walk
 * reaches it, no view draws it and nothing can say which folder it came out of. A host that
 * returns matches without the folders above them gets an empty result that looks exactly like
 * "nothing matched" — which is the hardest kind of mistake to find, so it is named instead.
 *
 * Counted and warned ONCE per graft rather than per row, because the failure is a
 * misunderstood contract and a search can match thousands of files.
 *
 * @returns a NEW map — the engine's registry is a `shallowRef` and swaps wholesale
 */
export function graftItems(
	registry: Map<string, VobItem>,
	items: VobFlatItemInput[],
): Map<string, VobItem> {
	const next = new Map(registry);
	const arriving = ingestFlatItems(items);
	for (const [id, item] of arriving) next.set(id, item);

	// Over what actually landed, not over the argument: `ingestFlatItems` drops a row with no
	// id, and counting one of those as an orphan would report the wrong mistake.
	let orphans = 0;
	for (const item of arriving.values()) {
		const parent = item.parentId;
		if (parent === null || parent === undefined) continue;
		if (!next.has(parent)) orphans++;
	}
	if (orphans > 0) {
		console.warn(
			`[VueOmniBrowser] A searchLoader returned ${orphans} item(s) whose parent is not in ` +
			`the registry and did not arrive with them. A registry is parent-linked, so those ` +
			`rows are attached to nothing and cannot be drawn — return the folders between a ` +
			`match and the searched folder as well. @see VobConfig.searchLoader.`,
		);
	}
	return next;
}

/** Remove an item and everything beneath it. The subtree of a folder that is no longer there. */
function forget(registry: Map<string, VobItem>, id: string): void {
	for (const child of getChildIds(id, registry)) forget(registry, child);
	registry.delete(id);
}
