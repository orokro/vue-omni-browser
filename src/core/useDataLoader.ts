/**
 * @file core/useDataLoader.ts
 * @description Lazy, per-folder loading for VueOmniBrowser.
 *
 * ── THE HOLE THIS FILLS ──────────────────────────────────────────────────────────
 * `config.dataLoader` has been declared in `types.ts` since the library was written, is
 * referenced in three comments, and was never implemented. Same class of thing as
 * `recursiveSearch` and `noDrop`: the prop exists, the documentation describes it, and
 * nothing reads it. (All three are implemented now — `recursiveSearch` @see
 * `getDescendantIds`, and `noDrop` @see `dropzoneOpts`, which was the last of them.)
 *
 * It is the blocker for browsing anything that cannot be walked up front. `assets://` and
 * `library://` hand VOB a complete `:data` array because a project and a library are small
 * and already in memory. A filesystem is neither — enumerating `C:\` to show a folder is not
 * a thing to do, and on a network drive it is not a thing that finishes.
 *
 * ── THE REGISTRY BECOMES INCREMENTAL, AND THAT IS THE WHOLE DESIGN ───────────────
 * Without a loader the registry IS the dataset: `:data` changes, the registry is rebuilt.
 * With one, the registry is whatever has been visited so far, and each listing replaces one
 * folder's children inside it. @see mergeChildren, where the "a child that went takes its
 * subtree" rule is argued.
 *
 * So `:data` is ignored entirely when a loader is configured. Two sources of truth for the
 * same registry would be a race on every navigation, and the prop has no sensible meaning
 * when the whole point is that the data is not all here.
 *
 * ── A LOAD IS CACHED UNTIL SOMETHING INVALIDATES IT ─────────────────────────────
 * Re-listing on every visit would make Up-then-down a disk read, and Back a disk read, and
 * column view a disk read per column as the pointer moves. So a folder is loaded once and
 * `refresh()` is what re-reads it — which is also why `assets://` can leave VOB's own Refresh
 * button out and `library://` cannot: there, something else can change the folder.
 *
 * ── AND STALE REPLIES ARE DROPPED ───────────────────────────────────────────────
 * Clicking through three folders faster than the disk answers leaves three loads in flight,
 * and they can land in any order. Each request carries a sequence number per folder and only
 * the latest is merged — without which a slow listing of the folder you have left arrives
 * after the fast one you are in and quietly replaces it.
 */

import { ref, watch, type Ref } from 'vue';
import type { VobConfig } from '../types';
import type { VobEngine } from './useVobEngine';
import type { VobNavigation } from './useNavigation';

/** The key a folder is cached under. `null` is the roots, and a Map needs something sayable. */
const ROOT = '\u0000root';

const keyOf = (parentId: string | null): string => parentId ?? ROOT;

export interface VobDataLoading {
	/** True while any folder is being read. Drives the browser's loading overlay. */
	readonly busy: Readonly<Ref<boolean>>;
	/** Why the last load failed, or null. A sentence, for the empty state to show. */
	readonly failure: Readonly<Ref<string | null>>;
	/** Load this folder unless it is already loaded. Safe to call on every render. */
	ensure: (parentId: string | null) => void;
	/** Forget a folder's listing so the next `ensure` reads it again. */
	invalidate: (parentId: string | null) => void;
	/** Forget everything. What `refresh()` does when the whole browser should re-read. */
	invalidateAll: () => void;
}

export function useDataLoader(
	config: Ref<VobConfig>,
	engine: VobEngine,
	navigation: VobNavigation,
): VobDataLoading {
	/** Folders whose listing is in the registry. */
	const loaded = new Set<string>();
	/** The latest request number per folder, so an overtaken reply can be recognised. */
	const sequence = new Map<string, number>();
	const inFlight = ref(0);

	const busy = ref(false);
	const failure = ref<string | null>(null);

	function ensure(parentId: string | null): void {
		const loader = config.value.dataLoader;
		if (!loader) return;
		const key = keyOf(parentId);
		if (loaded.has(key)) return;

		const seq = (sequence.get(key) ?? 0) + 1;
		sequence.set(key, seq);
		inFlight.value++;
		busy.value = true;

		/*
			The loader is handed the folder's ID, and `''` for the roots rather than the
			sentinel above — the signature in `types.ts` says `(path: string)`, and a host
			writing `if (!path) return this.roots()` is the obvious reading of it.
		*/
		void Promise.resolve(loader(parentId ?? ''))
			.then((items) => {
				// Overtaken: a later request for this same folder is already out, and its
				// answer is the current one. Merging this would undo it.
				if (sequence.get(key) !== seq) return;
				loaded.add(key);
				failure.value = null;
				engine.putChildren(parentId, items);
			})
			.catch((error: unknown) => {
				if (sequence.get(key) !== seq) return;
				// NOT marked loaded, so a retry is one `refresh()` away rather than needing
				// the folder to be left and re-entered.
				failure.value = error instanceof Error ? error.message : String(error);
			})
			.finally(() => {
				inFlight.value--;
				if (inFlight.value <= 0) { inFlight.value = 0; busy.value = false; }
			});
	}

	function invalidate(parentId: string | null): void {
		loaded.delete(keyOf(parentId));
	}

	function invalidateAll(): void {
		loaded.clear();
	}

	/*
		Every folder ON the path, not only the one that is open.

		A deep link, a Back that jumps several levels, and column view all need the ancestors
		present: the breadcrumb is built from them, and a column with nothing in it is a column
		the user cannot click back into. The root is always ensured because it is the one
		listing that is never anybody's child.
	*/
	watch(
		() => [config.value.dataLoader, ...navigation.currentPathIds.value] as const,
		() => {
			ensure(null);
			for (const id of navigation.currentPathIds.value) ensure(id);
		},
		{ immediate: true },
	);

	return { busy, failure, ensure, invalidate, invalidateAll };
}
