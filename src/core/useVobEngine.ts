/**
 * @file core/useVobEngine.ts
 * @description The core registry engine for VueOmniBrowser.
 *
 * Responsibilities:
 *  - Ingest :data (hierarchical or flat) into a reactive flat registry Map.
 *  - Watch :data for changes and automatically re-ingest.
 *  - Provide item/children lookup methods.
 *  - Expose a path-repair utility so useNavigation can snap to valid ancestors
 *    when data changes underneath the current view.
 *  - Emit a signal when the registry is rebuilt so dependents can re-validate.
 *
 * This composable is intended to be called once in VueOmniBrowser.vue and then
 * provided via provide/inject to all child components.
 */

import { shallowRef, computed, watch, isReactive, onScopeDispose, type Ref } from 'vue';
import type {
	VobItem,
	VobConfig,
	VobDataSpec,
	VobHierarchicalItemInput,
	VobFlatItemInput,
	VobTypeDefinition,
} from '../types';
import {
	flattenHierarchy, ingestFlatItems, extractRootIds, getDescendantIds,
	mergeChildren, graftItems,
} from '../utils/treeUtils';
import { repairPath } from '../utils/pathUtils';
import { generateId } from '../utils/idUtils';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

/** The return type of useVobEngine, injected throughout the component tree. */
export interface VobEngine {
	/** The flat item registry. Changes trigger a new shallowRef value. */
	registry: Readonly<Ref<Map<string, VobItem>>>;
	/** IDs of all root-level items, in insertion order. */
	rootIds: Readonly<Ref<string[]>>;
	/**
	 * Looks up a single item by ID.
	 * @returns The VobItem, or undefined if not found.
	 */
	getItem: (id: string) => VobItem | undefined;
	/**
	 * What to call an item: its name, or — for an id not in the registry yet — the consumer's
	 * `labelOfId`, or the id. @see VobConfig.labelOfId.
	 */
	nameOf: (id: string) => string;
	/**
	 * Returns visible children of a given parent, respecting showHidden and itemFilter.
	 * Pass null to get root-level items.
	 */
	getChildren: (parentId: string | null) => VobItem[];
	/**
	 * Everything beneath a parent, at any depth, with the same visibility rules.
	 *
	 * What a recursive search shows. Separate from `getChildren` rather than a flag on it,
	 * because every other caller wants one folder's contents and a flag they all have to pass
	 * `false` to is a flag somebody eventually passes wrong.
	 */
	getDescendants: (parentId: string | null) => VobItem[];
	/**
	 * Looks up the VobTypeDefinition for a given type slug.
	 * @returns The type definition, or undefined if the slug is not in the dataSpec.
	 */
	getTypeDefinition: (typeSlug: string) => VobTypeDefinition | undefined;
	/**
	 * Returns the longest valid prefix of the supplied path.
	 * Used by useNavigation to snap back to a valid ancestor on data change.
	 */
	repairPath: (pathIds: string[]) => string[];
	/**
	 * Manually re-ingests the current data. Called by refresh() in the public API.
	 */
	refresh: () => void;
	/**
	 * Replaces one folder's children, for `config.dataLoader`. @see mergeChildren.
	 *
	 * Everything else in the registry is left alone — the ancestors above the folder are the
	 * breadcrumb and the Up button, and a listing of one folder says nothing about them.
	 */
	putChildren: (parentId: string | null, items: VobFlatItemInput[]) => void;
	/**
	 * Add items without removing any, for `config.searchLoader`. @see graftItems.
	 *
	 * A search says what matched and nothing about what did not, so the opposite rule to
	 * `putChildren` above: a folder the reply never mentioned has not been emptied.
	 */
	graftItems: (items: VobFlatItemInput[]) => void;
	/**
	 * Adds a new item to the registry and returns its assigned ID.
	 * Does NOT mutate the user's :data prop — the engine emits the change event instead.
	 */
	createItem: (data: Omit<VobItem, 'id'>) => string;
	/**
	 * Removes items from the registry by ID.
	 * Does NOT mutate the user's :data prop.
	 * @returns The IDs that were actually removed.
	 */
	deleteItems: (ids: string[]) => string[];
	/**
	 * Patches a single item in the registry with the provided fields.
	 * Does NOT mutate the user's :data prop.
	 * @returns True if the item was found and updated; false if the ID is unknown.
	 */
	updateItem: (id: string, updates: Partial<Omit<VobItem, 'id'>>) => boolean;
	/**
	 * Moves items to a new parent folder.
	 * Silently skips any ID that doesn't exist or would create a cycle
	 * (i.e. moving a folder into one of its own descendants).
	 * @param ids      - IDs of items to move.
	 * @param parentId - The destination folder ID, or null to move to root.
	 * @returns The IDs that were actually moved.
	 */
	moveItems: (ids: string[], parentId: string | null) => string[];
	/**
	 * Returns a name that does not clash with any existing child of `parentId`.
	 * If `baseName` is already unique, returns it unchanged.
	 * Otherwise appends " 2", " 3", … until a free slot is found.
	 *
	 * @example
	 * // "New Folder" already exists → returns "New Folder 2"
	 * engine.uniqueChildName('New Folder', currentFolderId)
	 */
	uniqueChildName: (baseName: string, parentId: string | null) => string;
	/**
	 * A counter that increments each time the registry is rebuilt from source data.
	 * Watchers can use this to detect bulk data changes vs. single-item mutations.
	 */
	registryVersion: Readonly<Ref<number>>;
	/**
	 * A counter that increments only on internal user-driven mutations
	 * (create, delete, rename, move). Does NOT increment when the registry is
	 * rebuilt from the :data prop — use this to drive onDataChanged so that
	 * feeding the emitted items back into :data does not create an update loop.
	 */
	mutationVersion: Readonly<Ref<number>>;
	/**
	 * Detailed information about the last internal mutation.
	 * Used by the root component to emit granular events.
	 */
	lastMutation: Readonly<Ref<{
		type: 'create' | 'delete' | 'update' | 'move';
		payload: any;
	} | null>>;
}

// ----------------------------------------------------------------
// Injection key (used with provide/inject in Vue)
// ----------------------------------------------------------------

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/**
 * Creates and returns the VobEngine for a VueOmniBrowser instance.
 *
 * @param config - Reactive config ref from the parent component.
 * @param dataSpec - Reactive dataSpec ref from the parent component.
 * @param data - Reactive data ref from the parent component (array of items).
 */
export function useVobEngine(
	config: Ref<VobConfig>,
	dataSpec: Ref<VobDataSpec>,
	data: Ref<VobHierarchicalItemInput[] | VobFlatItemInput[]>,
): VobEngine {
	// The canonical flat registry. shallowRef means Vue tracks the reference
	// itself, not the contents — we replace the whole Map on each ingest for
	// predictable reactivity.
	const registry = shallowRef<Map<string, VobItem>>(new Map());

	// Incremented each time ingestData() runs a full rebuild from source data.
	const registryVersion = shallowRef(0);
	// Incremented only by internal user-driven mutations (not prop re-ingests).
	const mutationVersion = shallowRef(0);
	const lastMutation = shallowRef<{ type: 'create' | 'delete' | 'update' | 'move'; payload: any } | null>(null);

	// ----------------------------------------------------------------
	// Ingestion
	// ----------------------------------------------------------------

	/**
	 * Rebuilds the registry from the current :data prop value.
	 * Called on mount and whenever :data changes.
	 */
	function ingestData(rawData: VobHierarchicalItemInput[] | VobFlatItemInput[]): void {
		/*
			── A CONFIGURED `dataLoader` OWNS THE REGISTRY, AND `:data` IS IGNORED ──────
			Two sources of truth for one registry is a race on every navigation: a listing
			lands, then a `:data` watcher fires and rebuilds from a prop the host never
			intended as the dataset. The prop has no sensible meaning anyway when the whole
			premise is that the data is not all here. @see useDataLoader.
		*/
		if (config.value.dataLoader) return;
		const mode = config.value.dataMode ?? 'hierarchical';
		let newMap: Map<string, VobItem>;

		if (mode === 'flat') {
			newMap = ingestFlatItems(rawData as VobFlatItemInput[]);
		} else {
			newMap = flattenHierarchy(rawData as VobHierarchicalItemInput[], null, new Map());
		}

		registry.value = newMap;
		registryVersion.value++;
	}

	/*
		── THE :data WATCHER: A NEW ARRAY ALWAYS, AN EDIT IN PLACE ONLY IF IT COULD BE SEEN ─────
		It was one `deep: true` watch, so that renaming an item inside a REACTIVE array re-ingests.
		The price was a walk of every row of every array, on every mount, whether or not the
		array was reactive — and a plain array, which is what almost every host passes (a
		`computed` returns one), can be edited in place all day without Vue seeing it. The walk
		bought nothing there and was the largest single cost of opening a browser over a big
		listing: Noodle's file picker over a sample library, measured, 1.25 s of a 1.35 s mount at
		102,000 rows.

		So the identity is watched always, and the CONTENTS are watched deeply only when the host
		handed in something reactive — the one case where an in-place edit is visible and the
		old behaviour is kept exactly. Re-armed per array, because a host may swap a plain array
		for a reactive one or back.
	*/
	let stopDeep: (() => void) | null = null;
	watch(
		data,
		(newData) => {
			ingestData(newData);
			stopDeep?.();
			stopDeep = isReactive(newData)
				? watch(newData, () => ingestData(newData), { deep: true })
				: null;
		},
		{ immediate: true },
	);
	// A watcher made in a later callback belongs to no scope, so it is stopped by hand.
	onScopeDispose(() => stopDeep?.());

	// ----------------------------------------------------------------
	// Derived state
	// ----------------------------------------------------------------

	/**
	 * IDs of all root-level items, recomputed whenever the registry changes.
	 * Memoised as a computed so multiple consumers don't recompute independently.
	 */
	const rootIds = computed<string[]>(() => extractRootIds(registry.value));

	/*
		── EVERY FOLDER'S CHILDREN, INDEXED ONCE PER REGISTRY ──────────────────────────────
		`getChildIds` scans the whole registry, and `getChildren` was that scan per call — once
		per folder a view asks about, per render. Cheap at a few hundred rows and the next cost
		in line at a library's hundred thousand, once the `:data` walk was gone.

		One pass per REGISTRY rather than per question. Safe because the registry is never edited
		in place: every mutation here builds a new Map and swaps it in, so a new Map is exactly
		when the answer can change. Keyed by the raw `parentId`, so `null` and `undefined` stay
		as distinct as `getChildIds`' `===` keeps them, and in insertion order, as its scan was.
	*/
	const childIndex = computed(() => {
		const index = new Map<string | null | undefined, string[]>();
		for (const [id, item] of registry.value) {
			const list = index.get(item.parentId);
			if (list) list.push(id);
			else index.set(item.parentId, [id]);
		}
		return index;
	});

	// ----------------------------------------------------------------
	// Lookup helpers
	// ----------------------------------------------------------------

	/**
	 * Returns the VobItem for the given ID, or undefined.
	 */
	function getItem(id: string): VobItem | undefined {
		return registry.value.get(id);
	}

	/** @see VobEngine.nameOf. */
	function nameOf(id: string): string {
		const held = registry.value.get(id);
		if (held) return held.name;
		return config.value.labelOfId?.(id) ?? id;
	}

	/**
	 * Returns visible children of the given parentId.
	 *
	 * Applies, in order:
	 *  1. `showHidden` — filters out items where hidden === true.
	 *  2. `itemFilter` — applies the user-supplied predicate.
	 */
	function getChildren(parentId: string | null): VobItem[] {
		return visible(childIndex.value.get(parentId) ?? []);
	}

	/**
	 * Everything beneath a parent. @see the interface, and `getDescendantIds`.
	 *
	 * The visibility rules are the SAME ones, applied the same way, which is the whole reason
	 * they were lifted out of `getChildren`: a hidden file or one the host's `itemFilter`
	 * rejects must not reappear two folders down because a different accessor forgot to ask.
	 */
	function getDescendants(parentId: string | null): VobItem[] {
		return visible(getDescendantIds(parentId, registry.value));
	}

	/** The ids a view may draw, in order. `showHidden` and `itemFilter`, once. */
	function visible(ids: readonly string[]): VobItem[] {
		const showHidden = config.value.showHidden ?? false;
		const itemFilter = config.value.itemFilter;

		return ids.reduce<VobItem[]>((acc, id) => {
			const item = registry.value.get(id);
			if (!item) return acc;
			if (!showHidden && item.hidden) return acc;
			if (itemFilter && !itemFilter(item)) return acc;
			acc.push(item);
			return acc;
		}, []);
	}

	/**
	 * Looks up a VobTypeDefinition by slug from the current dataSpec.
	 */
	function getTypeDefinition(typeSlug: string): VobTypeDefinition | undefined {
		return dataSpec.value.types.find((t) => t.slug === typeSlug);
	}

	/**
	 * Exposes repairPath bound to the current registry.
	 * Called by useNavigation whenever registryVersion changes.
	 */
	function repairCurrentPath(pathIds: string[]): string[] {
		return repairPath(pathIds, registry.value);
	}

	// ----------------------------------------------------------------
	// Programmatic mutations
	// These only affect the internal registry and trigger the onDataChanged
	// event. They do NOT mutate the user's reactive :data prop.
	// ----------------------------------------------------------------

	/**
	 * Adds a single item to the registry.
	 * @returns The newly assigned ID.
	 */
	function createItem(data: Omit<VobItem, 'id'>): string {
		const id = generateId();
		const newItem = { id, ...data } as VobItem;

		// Build a new Map to ensure shallowRef triggers reactivity.
		const newMap = new Map(registry.value);
		newMap.set(id, newItem);
		registry.value = newMap;
		lastMutation.value = { type: 'create', payload: newItem };
		registryVersion.value++;
		mutationVersion.value++;

		return id;
	}

	/**
	 * Removes items from the registry by ID. Also removes their descendants.
	 *
	 * Items marked `noDelete` are silently skipped — both directly-
	 * targeted ids AND ids that would have been cascaded as descendants
	 * of a deleted folder. So a delete-folder operation that contains a
	 * protected child will preserve the child (it gets re-parented to
	 * the deleted folder's parent so it doesn't dangle under a removed
	 * ancestor).
	 *
	 * @returns The IDs that were actually removed (including cascaded descendants).
	 */
	function deleteItems(ids: string[]): string[] {
		const toRemove = new Set<string>();
		const itemsToDelete: VobItem[] = [];
		const protectedSurvivors: { item: VobItem; reparentTo: string | null }[] = [];

		// Collect the target IDs plus all their descendants recursively.
		// `reparentTo` tracks the would-be ancestor's parent so a
		// protected descendant can be lifted out of the cascade.
		function collectDescendants(id: string, reparentTo: string | null): void {
			if (toRemove.has(id)) return;
			const item = registry.value.get(id);
			if (!item) return;

			if (item.noDelete) {
				// Refuse to delete this item. If it's a descendant of
				// something else we DO delete, lift it up to the
				// ancestor's parent so the tree stays well-formed.
				protectedSurvivors.push({ item, reparentTo });
				// Walk children — they're still candidates for deletion
				// unless they're also protected.
				for (const [childId, child] of registry.value) {
					if (child.parentId === id) collectDescendants(childId, id);
				}
				return;
			}

			itemsToDelete.push(item);
			toRemove.add(id);
			for (const [childId, child] of registry.value) {
				if (child.parentId === id) collectDescendants(childId, id);
			}
		}

		for (const id of ids) {
			const item = registry.value.get(id);
			if (!item) continue;
			// Direct top-level protection: a noDelete item targeted
			// directly is just skipped (no reparenting needed since
			// it's still under its original parent).
			if (item.noDelete) continue;
			collectDescendants(id, item.parentId);
		}

		if (toRemove.size === 0 && protectedSurvivors.length === 0) return [];

		const newMap = new Map(registry.value);
		for (const id of toRemove) newMap.delete(id);
		// Reparent any protected survivors whose original parent is
		// now gone. Skip ones whose parent is intact (the cascade
		// stopped at them).
		for (const { item, reparentTo } of protectedSurvivors) {
			if (toRemove.has(item.parentId ?? '')) {
				newMap.set(item.id, { ...item, parentId: reparentTo });
			}
		}
		registry.value = newMap;
		lastMutation.value = { type: 'delete', payload: itemsToDelete };
		registryVersion.value++;
		mutationVersion.value++;

		return [...toRemove];
	}

	/**
	 * Patches a single item in the registry with the provided fields.
	 * Triggers reactivity by replacing the registry Map reference.
	 *
	 * Honors the `noRename` flag: if the item has `noRename: true` and
	 * the patch tries to set `name`, that one field is silently dropped
	 * from the patch. Other fields still apply — so a noRename item can
	 * still update its mtime, size, custom metadata, etc.
	 *
	 * @returns True if the item was found and updated; false if the ID is unknown.
	 */
	function updateItem(id: string, updates: Partial<Omit<VobItem, 'id'>>): boolean {
		const item = registry.value.get(id);
		if (!item) return false;

		// Strip the protected `name` field when noRename is set. Use a
		// shallow clone so we don't mutate the caller's argument.
		let effectiveUpdates = updates;
		if (item.noRename && 'name' in updates) {
			const { name: _droppedName, ...rest } = updates;
			void _droppedName;
			effectiveUpdates = rest;
			// If the only thing the caller asked to change was the
			// name, this is a true no-op — bail without bumping
			// versions or firing watchers.
			if (Object.keys(effectiveUpdates).length === 0) return false;
		}

		const newItem = { ...item, ...effectiveUpdates } as VobItem;
		const newMap = new Map(registry.value);
		newMap.set(id, newItem);
		registry.value = newMap;
		lastMutation.value = { type: 'update', payload: newItem };
		registryVersion.value++;
		mutationVersion.value++;

		return true;
	}

	/**
	 * Moves items to a new parent, skipping items that don't exist or would
	 * create a cycle (a folder moved into one of its own descendants).
	 *
	 * @param ids      - IDs to move.
	 * @param parentId - Destination parent ID, or null for root.
	 * @returns The IDs that were actually moved.
	 */
	function moveItems(ids: string[], parentId: string | null): string[] {
		/**
		 * Returns all descendant IDs of the given item (recursively).
		 * Used to detect cycles (can't move a folder into its own child).
		 */
		function getDescendantIds(id: string): Set<string> {
			const result = new Set<string>();
			const stack = [id];
			while (stack.length) {
				const current = stack.pop()!;
				for (const [, item] of registry.value) {
					if (item.parentId === current) {
						result.add(item.id);
						stack.push(item.id);
					}
				}
			}
			return result;
		}

		const movedIds: string[] = [];
		const movedItems: VobItem[] = [];
		const newMap = new Map(registry.value);

		for (const id of ids) {
			const item = newMap.get(id);
			if (!item) continue;

			// Prevent moving an item into itself or into one of its descendants.
			if (parentId !== null) {
				if (id === parentId) continue;
				if (getDescendantIds(id).has(parentId)) continue;
			}

			const newItem = { ...item, parentId };
			newMap.set(id, newItem);
			movedIds.push(id);
			movedItems.push(newItem);
		}

		if (movedIds.length) {
			registry.value = newMap;
			lastMutation.value = { type: 'move', payload: { items: movedItems, targetFolderId: parentId } };
			registryVersion.value++;
			mutationVersion.value++;
		}

		return movedIds;
	}

	/**
	 * Re-ingests the current :data prop value.
	 * Called by the public refresh() API and internally after async dataLoader calls.
	 */
	function refresh(): void {
		ingestData(data.value);
	}

	/**
	 * Replace one folder's children, leaving the rest of the registry alone.
	 *
	 * The write end of `config.dataLoader`. Separate from `ingestData` because the two have
	 * opposite scopes — that one is told the whole dataset, this one is told one folder — and
	 * `mergeChildren` is where the difference is argued.
	 *
	 * `registryVersion` and not `mutationVersion`: a listing arriving is new INFORMATION about
	 * what is there, not an edit the user made, and the host's `onDataChanged` should not fire
	 * for it.
	 */
	function putChildren(parentId: string | null, items: VobFlatItemInput[]): void {
		registry.value = mergeChildren(registry.value, parentId, items);
		registryVersion.value++;
	}

	/**
	 * Add what a search found, leaving everything already known in place.
	 *
	 * The write end of `config.searchLoader`, and `registryVersion` for the same reason
	 * `putChildren` uses it: results arriving are new information about what exists, not an
	 * edit the user made, so the host's `onDataChanged` should not fire for them.
	 */
	function graft(items: VobFlatItemInput[]): void {
		if (items.length === 0) return;
		registry.value = graftItems(registry.value, items);
		registryVersion.value++;
	}

	/**
	 * Returns a name that does not conflict with any existing child of parentId.
	 * If baseName is already unique, returns it unchanged.
	 * Otherwise tries "baseName 2", "baseName 3", … until a free slot is found.
	 *
	 * @param baseName - The preferred name.
	 * @param parentId - The parent folder to check siblings against (null = root).
	 */
	function uniqueChildName(baseName: string, parentId: string | null): string {
		const siblings = getChildren(parentId).map((i) => i.name);
		if (!siblings.includes(baseName)) return baseName;
		let counter = 2;
		while (siblings.includes(`${baseName} ${counter}`)) counter++;
		return `${baseName} ${counter}`;
	}

	// ----------------------------------------------------------------
	// Return
	// ----------------------------------------------------------------

	return {
		registry,
		rootIds,
		registryVersion,
		mutationVersion,
		// lastMutation was declared on the VobEngine interface and
		// populated by createItem / deleteItems / updateItem /
		// moveItems, but the return object had been missing it — so
		// the root component's granular event emit (`onCreate` /
		// `onDelete` / `onRename` / `onMove`) had nothing to read
		// off the engine. Wired up so consumers actually get the
		// per-mutation payloads they're entitled to.
		lastMutation,
		getItem,
		nameOf,
		getChildren,
		getDescendants,
		getTypeDefinition,
		repairPath: repairCurrentPath,
		refresh,
		putChildren,
		graftItems: graft,
		createItem,
		deleteItems,
		updateItem,
		moveItems,
		uniqueChildName,
	};
}
