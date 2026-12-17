/**
 * @file core/useVisibleItems.ts
 * @description The one answer to "what is on screen", computed once and read by everything.
 *
 * ── IT WAS FOUR COPIES OF THE SAME PIPELINE ─────────────────────────────────────────
 * `ListView`, `IconView`, `ColumnView` and `useKeyboardShortcuts` each wrote
 *
 *     applyToItems(searchingBelow ? getDescendants(folder) : getChildren(folder), spec)
 *
 * independently. Three of those are Vue `computed`s, which cache separately, and the fourth is
 * a plain FUNCTION — so the keyboard re-ran the whole pipeline on every keypress with no cache
 * at all. One expression in four places also means one scope decision in four places, which is
 * how a view ends up drawing a different list from the one the arrow keys are walking.
 *
 * ── AND THE PIPELINE TURNED OUT TO BE THE EXPENSIVE THING IN THE BROWSER ────────────
 * Greg, on a library of 11,192 files in 248 folders: *"searching still locks up, but it does
 * eventually complete… the first key stroke locks up. It does keep recording keyboard events,
 * so eventually it will show what I typed and complete the search."*
 *
 * Measured on that library in a real browser, turning a recursive search on: **5,045ms with
 * the main thread never yielding once.** The useful part of the measurement is what happened
 * when only the number of MATCHES varied, at the same registry size and the same amount of
 * walking and filtering:
 *
 * | rows drawn | blocked |
 * |---|---|
 * | 1 | 63ms |
 * | 111 | 41ms |
 * | 1,111 | 310ms |
 * | 11,192 | 4,325ms |
 *
 * So the walk, the filter and the sort together are about 45ms of it and **the other 4,280ms
 * is DOM construction** — roughly 0.38ms per row, and none of the four views virtualise. Which
 * makes the obvious fix the wrong one: an interruptible or worker-side search would buy 45ms
 * out of 4,325, because the freeze is Vue building eleven thousand rows in one flush and
 * nothing can be yielded out of that.
 *
 * Two things actually move it, and both are here:
 *
 *   1. **A cap on the deep list.** @see VobConfig.searchLimit. It is the only lever on the
 *      4,280.
 *   2. **One settled query.** @see VobSortFilter.settledQuery, which is why `k`, `ki` and
 *      `kic` no longer each cost a full pass.
 */

import { computed, type ComputedRef, type Ref } from 'vue';
import type { VobConfig, VobDataSpec, VobItem } from '../types';
import type { VobEngine } from './useVobEngine';
import type { VobNavigation } from './useNavigation';
import type { VobSortFilter } from './useSortFilter';

/**
 * How many rows a deep search draws when the host has not said.
 *
 * Chosen from the measurement above rather than by feel: it is the row count whose DOM cost
 * stays inside one or two frames on a library-sized registry. A search that matches eleven
 * thousand files has not told anybody anything anyway — the answer to it is a narrower query,
 * which is what the strip above the list says.
 */
export const DEFAULT_SEARCH_LIMIT = 300;

export interface VobVisibleItems {
	/** What the active view draws, in order: filtered, sorted, and capped if deep. */
	items: ComputedRef<VobItem[]>;
	/** How many matched before the cap. Equal to `items.length` when nothing was cut. */
	total: ComputedRef<number>;
	/** True when the cap actually cut something, which is when the strip appears. */
	capped: ComputedRef<boolean>;
	/**
	 * One folder's children, sorted and filtered, with no deep walk and no cap.
	 *
	 * For column view's ancestors — every column but the last is a folder you came through,
	 * and those are bounded by being folders. @see ColumnView.
	 */
	childrenOf: (parentId: string | null) => VobItem[];
}

export function useVisibleItems(
	config: Ref<VobConfig>,
	dataSpec: Ref<VobDataSpec>,
	engine: VobEngine,
	navigation: VobNavigation,
	sortFilter: VobSortFilter,
): VobVisibleItems {

	/**
	 * The deep list, uncapped, or null when no deep search is running.
	 *
	 * Split from `items` so that `total` does not need its own copy of the pipeline. Both read
	 * this one computed, so the expensive part happens once per keystroke no matter how many
	 * things ask.
	 */
	const matches = computed<VobItem[] | null>(() => {
		if (!sortFilter.searchingBelow.value) return null;
		/*
			Empty for the 150ms after the first keystroke, which is the gap the debounce exists
			to create. Answering `[]` there would blank the list and then refill it — a flash on
			every word typed. Answering null falls through to the folder's own children, so what
			stays on screen is where the user actually is.
		*/
		const query = sortFilter.settledQuery.value;
		if (query.length === 0) return null;

		return sortFilter.applyToItems(
			engine.getDescendants(navigation.currentFolderId.value), dataSpec.value, query,
		);
	});

	const limit = computed<number>(() => {
		const asked = config.value.searchLimit;
		// 0 and below mean "no cap", which a host browsing something small may well want.
		if (asked === undefined) return DEFAULT_SEARCH_LIMIT;
		return asked > 0 ? asked : Number.POSITIVE_INFINITY;
	});

	const items = computed<VobItem[]>(() => {
		const deep = matches.value;
		if (deep === null) {
			return sortFilter.applyToItems(
				engine.getChildren(navigation.currentFolderId.value), dataSpec.value,
			);
		}
		return deep.length > limit.value ? deep.slice(0, limit.value) : deep;
	});

	const total = computed<number>(() => matches.value?.length ?? items.value.length);
	const capped = computed<boolean>(() => (matches.value?.length ?? 0) > limit.value);

	function childrenOf(parentId: string | null): VobItem[] {
		return sortFilter.applyToItems(engine.getChildren(parentId), dataSpec.value);
	}

	return { items, total, capped, childrenOf };
}
