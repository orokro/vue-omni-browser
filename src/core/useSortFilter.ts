/**
 * @file core/useSortFilter.ts
 * @description Sorting and filtering logic for the content area.
 *
 * Provides a reactive `applyToItems()` function that takes a raw list of VobItems
 * and returns a sorted and filtered copy ready for the active view to render.
 *
 * Three layers are applied in order:
 *  1. Type filter  — show only items whose type matches the selected filter slug.
 *  2. Search query — simple case-insensitive name match. What it matches AGAINST is the
 *                    view's business: the current folder's children, or everything beneath
 *                    it when `recursiveSearch` is on. @see `searchingBelow`.
 *  3. Sort         — sort by the active metaKey, ascending or descending.
 *     Folders (items with hasChildren === true in their type definition) are always
 *     sorted before files, matching OS-native behaviour.
 *
 * Injection key: VOB_SORT_FILTER_KEY
 */

import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import type { VobItem, VobDataSpec } from '../types';

/** How long the typing has to stop before a deep search runs. @see settledQuery. */
const SETTLE_MS = 150;

/**
 * One collator, reused, instead of `localeCompare` per comparison.
 *
 * ── THIS IS NOT A MICRO-OPTIMISATION, IT IS A FACTOR OF NINETEEN ────────────────────
 * `String(a).localeCompare(b, undefined, { … })` builds a collator on EVERY CALL, and a sort
 * of n items makes n log n of them. Measured on 9,000 names: 43.5ms per-call, 2.3ms with one
 * reused `Intl.Collator`, 0.8ms with a plain `<`. The options are identical either way — this
 * is the same comparison, hoisted.
 *
 * `undefined` for the locale deliberately: the browser's own, which is what `localeCompare`
 * with no locale did and what a file list in somebody's own language needs. A library full of
 * names a musician typed is exactly the case ASCII order gets wrong — `Éclair` after `zebra`.
 */
const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type SortDirection = 'asc' | 'desc';

export interface VobSortFilter {
	/** The metadata key currently used for sorting. Null means "default" (name, asc). */
	sortKey: Ref<string | null>;
	/** Sort direction. Default: 'asc'. */
	sortDirection: Ref<SortDirection>;
	/**
	 * Active type-filter slug. Only items whose `type` matches this are shown.
	 * Null means "all types visible".
	 */
	activeTypeFilter: Ref<string | null>;
	/**
	 * Live search query. Items whose `name` does not contain this string
	 * (case-insensitive) are hidden.
	 */
	searchQuery: Ref<string>;

	/**
	 * When true, a search looks under the current folder rather than only in it.
	 *
	 * ── "HERE AND BELOW", NOT "THE WHOLE DATASET" ──────────────────────────────────
	 * Which is what this prop said it would do while it did nothing, and is the wrong scope
	 * for the case that needs it most: a file browser rooted at a drive cannot answer "the
	 * whole dataset" at all, and a user who has navigated into a folder has already said
	 * where they are looking. From the root the two are the same thing, so the stronger
	 * reading is the degenerate case of this one rather than the other way round.
	 */
	recursiveSearch: Ref<boolean>;

	/**
	 * Whether the views should be drawing a deep list right now.
	 *
	 * The flag AND a non-empty query, because recursion with nothing to match is just a
	 * folder with everything under it dumped into it — which is not a view anybody asked for
	 * and is expensive on a large tree.
	 */
	searchingBelow: Readonly<Ref<boolean>>;

	/**
	 * Set the sort key. If the same key is provided twice, the direction toggles.
	 * Passing null resets to default (name, asc).
	 */
	setSortKey: (key: string | null) => void;

	/** Explicitly set the sort direction without changing the key. */
	setSortDirection: (direction: SortDirection) => void;

	/** Set the active type filter. Pass null to show all types. */
	setTypeFilter: (typeSlug: string | null) => void;

	/** Update the search query. */
	setSearchQuery: (query: string) => void;

	/** Toggle the recursive-search flag. */
	setRecursiveSearch: (value: boolean) => void;

	/**
	 * The query a DEEP search should be answering, which lags the typing.
	 *
	 * ── BECAUSE "kick" IS FOUR SEARCHES AND THE FIRST THREE ARE WASTE ───────────────
	 * Trimmed, and debounced behind `searchQuery` — so `k`, `ki` and `kic` never provoke a
	 * walk, a sort, a re-render or a round trip to the host. Greg, on a library of 11,192
	 * files: *"while typing, like 'kick' letter k, ki, kic dont need to be computed
	 * further."*
	 *
	 * It is NOT what the shallow search reads. Narrowing a folder you are looking at is a
	 * filter over a few hundred rows and is felt as lag the moment it stops being instant;
	 * what this exists for is the passes that cost hundreds of milliseconds each.
	 *
	 * Becoming EMPTY is immediate rather than debounced. Clearing the box is cheap by
	 * definition — it can only ever shorten the list — and it is the gesture somebody uses to
	 * escape a search that is being slow, which is the worst possible moment to make them
	 * wait for it.
	 */
	settledQuery: Readonly<Ref<string>>;

	/**
	 * Apply the active sort/filter state to the given item array.
	 * Returns a new sorted, filtered array — does not mutate the input.
	 *
	 * @param items - The unordered items for the current directory.
	 * @param dataSpec - The current dataSpec (used to detect folder types for grouping).
	 * @param query - The text to match names against, instead of the live `searchQuery`.
	 *   Passed by the deep path, which runs on `settledQuery`: filtering by one query a list
	 *   that was walked for another would show the user a mixture of the two.
	 */
	applyToItems: (items: VobItem[], dataSpec: VobDataSpec, query?: string) => VobItem[];

	/** True when any filter (type or search) is currently active. */
	hasActiveFilter: Readonly<Ref<boolean>>;
}

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/**
 * Creates and returns the sort/filter state for a VueOmniBrowser instance.
 */
export function useSortFilter(): VobSortFilter {
	const sortKey = ref<string | null>(null);
	const sortDirection = ref<SortDirection>('asc');
	const activeTypeFilter = ref<string | null>(null);
	const searchQuery = ref<string>('');
	const recursiveSearch = ref<boolean>(false);

	// ----------------------------------------------------------------
	// Setters
	// ----------------------------------------------------------------

	/**
	 * Sets the sort key. If called with the same key that is already active,
	 * the direction toggles (asc → desc → asc ...).
	 */
	function setSortKey(key: string | null): void {
		if (key === null) {
			sortKey.value = null;
			sortDirection.value = 'asc';
			return;
		}

		if (sortKey.value === key) {
			sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey.value = key;
			sortDirection.value = 'asc';
		}
	}

	function setSortDirection(direction: SortDirection): void {
		sortDirection.value = direction;
	}

	function setTypeFilter(typeSlug: string | null): void {
		activeTypeFilter.value = typeSlug;
	}

	function setSearchQuery(query: string): void {
		searchQuery.value = query;
	}

	function setRecursiveSearch(value: boolean): void {
		recursiveSearch.value = value;
	}

	// ----------------------------------------------------------------
	// Derived
	// ----------------------------------------------------------------

	const searchingBelow = computed(
		() => recursiveSearch.value && searchQuery.value.trim().length > 0,
	);

	/*
		── THE SETTLED QUERY ───────────────────────────────────────────────────────────
		@see VobSortFilter.settledQuery for what it is for. 150ms: long enough that a typed
		word is one search rather than six, short enough not to read as the browser being
		slow to answer.

		One timer, cleared on every keystroke, and emptying the box takes effect at once
		rather than waiting it out — the only direction that is always cheap.
	*/
	const settledQuery = ref<string>('');
	let settleTimer: ReturnType<typeof setTimeout> | null = null;

	watch(searchQuery, (live) => {
		if (settleTimer !== null) { clearTimeout(settleTimer); settleTimer = null; }
		const trimmed = live.trim();
		if (trimmed.length === 0) { settledQuery.value = ''; return; }
		settleTimer = setTimeout(() => {
			settleTimer = null;
			settledQuery.value = trimmed;
		}, SETTLE_MS);
	});

	onScopeDispose(() => {
		if (settleTimer !== null) clearTimeout(settleTimer);
	});

	const hasActiveFilter = computed(
		() => activeTypeFilter.value !== null || searchQuery.value.trim().length > 0,
	);

	// ----------------------------------------------------------------
	// Core pipeline
	// ----------------------------------------------------------------

	/**
	 * Compares two VobItem values for a given key. Returns a negative, zero, or
	 * positive number suitable for Array.prototype.sort.
	 */
	function compareValues(a: unknown, b: unknown): number {
		// Null / undefined → sort last.
		if (a === null || a === undefined) return 1;
		if (b === null || b === undefined) return -1;

		if (typeof a === 'number' && typeof b === 'number') {
			return a - b;
		}

		// Fall back to locale-aware string comparison. @see COLLATOR, which is the same
		// comparison with the collator built once instead of n log n times.
		return COLLATOR.compare(String(a), String(b));
	}

	/**
	 * Apply sort, type-filter and search-query to the supplied item array.
	 */
	function applyToItems(items: VobItem[], dataSpec: VobDataSpec, query?: string): VobItem[] {
		// Build a Set of "folder" type slugs for the grouping step.
		const folderTypes = new Set<string>(
			dataSpec.types.filter((t) => t.hasChildren).map((t) => t.slug),
		);

		// 1. Type filter
		let result = items;
		if (activeTypeFilter.value !== null) {
			result = result.filter((item) => item.type === activeTypeFilter.value);
		}

		// 2. Search query (name contains, case-insensitive). The caller may supply the text —
		// @see the `query` parameter, which the deep path uses to stay on one query.
		const needle = (query ?? searchQuery.value).trim().toLowerCase();
		if (needle.length > 0) {
			result = result.filter((item) => item.name.toLowerCase().includes(needle));
		}

		// 3. Sort
		const key = sortKey.value ?? 'name';
		const dir = sortDirection.value === 'asc' ? 1 : -1;

		result = [...result].sort((a, b) => {
			// Folders always before files (stable regardless of sort key).
			const aIsFolder = folderTypes.has(a.type);
			const bIsFolder = folderTypes.has(b.type);
			if (aIsFolder !== bIsFolder) return aIsFolder ? -1 : 1;

			// Primary sort by active key.
			const aVal = a[key];
			const bVal = b[key];
			const cmp = compareValues(aVal, bVal);
			if (cmp !== 0) return cmp * dir;

			// Tie-break by name ascending for stability.
			return compareValues(a.name, b.name);
		});

		return result;
	}

	// ----------------------------------------------------------------
	// Return
	// ----------------------------------------------------------------

	return {
		sortKey,
		sortDirection,
		activeTypeFilter,
		searchQuery,
		recursiveSearch,
		searchingBelow,
		settledQuery,
		setSortKey,
		setSortDirection,
		setTypeFilter,
		setSearchQuery,
		setRecursiveSearch,
		applyToItems,
		hasActiveFilter,
	};
}
