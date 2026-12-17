/**
 * @file core/useSearchLoader.ts
 * @description Letting the HOST answer a deep search, for a source this library cannot walk.
 *
 * ── THE OTHER HALF OF THE HOLE `dataLoader` WAS ──────────────────────────────────
 * `config.searchLoader` was declared in `types.ts` when the library was written and read by
 * nothing — the third of a set with `dataLoader` and `recursiveSearch`, both of which have
 * since been built. @see useDataLoader, which this file is deliberately shaped like, and
 * `getDescendantIds`, which is the walk this one feeds.
 *
 * ── WHY A WALK IS NOT ALWAYS AN ANSWER ───────────────────────────────────────────
 * `recursiveSearch` walks the registry. With `:data` the registry IS the dataset and the walk
 * is complete. With a `dataLoader` the registry is the folders somebody has opened, so the
 * same walk silently means *"the parts of your disk you have looked at this session"* — which
 * is why the file picker HID the toggle for `system://` rather than offering a scope nobody
 * meant. A host that can walk the real source is the only thing that can do better, so it is
 * asked.
 *
 * ── RESULTS GO INTO THE REGISTRY, NOT INTO A LIST BESIDE IT ──────────────────────
 * The tempting shape is a second list that the views draw when a deep search is on. It is the
 * wrong one: every single thing a view does with a row would then need a second path through
 * it. The folder caption is `getItem(parentId)?.name`; opening a folder walks `parentId`
 * upwards to build the path; the keyboard, the selection, the details pane and column view all
 * read the same registry. Grafting the reply in means a found row is an ORDINARY row, and the
 * four call sites that draw a deep list did not change at all.
 *
 * The price is the contract in `VobConfig.searchLoader`: a reply has to carry the folders
 * between a match and the searched folder, because a parent-linked registry cannot hold an
 * item whose parent is missing. @see graftItems, which counts those and says so.
 *
 * And both halves run: the registry walk draws what is already known the moment it is typed,
 * and the loader's answer arrives into the same list. On a lazy source the first half is
 * nearly empty; on `:data` with a `searchLoader` it is instant local results that a slower
 * remote answer then adds to. Neither case needed a mode.
 *
 * ── IT RUNS PER KEYSTROKE, WHICH IS WHAT MAKES IT DIFFERENT ──────────────────────
 * `useDataLoader` is driven by navigation — a click, a few a second at worst, and each folder
 * cached for ever after. This is driven by typing. So three things that one did not need:
 *
 * - a DEBOUNCE, because "kick" is four searches and the first three are of no interest;
 * - an ABORT, so the host can stop a disk walk it no longer has a reason to finish;
 * - and NO CACHE, because the query space is unbounded and a stale answer to a live query is
 *   worse than a slow one. A folder is a thing to remember; a search is not.
 *
 * The debounce is NOT here. It lives on `sortFilter.settledQuery`, because the registry walk
 * needs exactly the same one — a search that asked the host on a settled query while walking
 * the registry on a live one would be two searches, answered at different moments, merged into
 * one list. One timer, one query, both halves.
 */

import { onScopeDispose, ref, watch, type Ref } from 'vue';
import type { VobConfig } from '../types';
import type { VobEngine } from './useVobEngine';
import type { VobNavigation } from './useNavigation';
import type { VobSortFilter } from './useSortFilter';

export interface VobSearchLoading {
	/** True while the host is answering. Feeds the same overlay a folder load does. */
	readonly busy: Readonly<Ref<boolean>>;
	/** Why the last search failed, or null. A sentence, for the error bar to show. */
	readonly failure: Readonly<Ref<string | null>>;
	/**
	 * True when the host said its last answer was cut short. @see VobSearchReply.
	 *
	 * What it changes is one word on screen — "of at least 2000" rather than "of 2000" — and
	 * that word is the difference between a count and a cap presented as a count.
	 */
	readonly partial: Readonly<Ref<boolean>>;
}

export function useSearchLoader(
	config: Ref<VobConfig>,
	engine: VobEngine,
	navigation: VobNavigation,
	sortFilter: VobSortFilter,
): VobSearchLoading {
	const busy = ref(false);
	const failure = ref<string | null>(null);
	const partial = ref(false);

	let abort: AbortController | null = null;
	/**
	 * The request number. Bumped by `stop()` as well as by each request, which is the part
	 * worth being careful about: aborting is a REQUEST to the host and not all hosts honour
	 * it, so a reply can still arrive from a search the user has already moved on from.
	 * Invalidating here means that reply is dropped whether or not the signal was read.
	 */
	let sequence = 0;

	/** Give up on whatever is in flight. Idempotent. */
	function stop(): void {
		sequence++;
		if (abort) { abort.abort(); abort = null; }
		busy.value = false;
	}

	function ask(loader: NonNullable<VobConfig['searchLoader']>, query: string): void {
		const mine = ++sequence;
		const controller = new AbortController();
		abort = controller;
		busy.value = true;

		// `''` for the roots rather than null, which is the convention `dataLoader` set and the
		// one a host writing `if (!under) return this.searchEverything(q)` expects.
		void Promise.resolve(
			loader(query, navigation.currentFolderId.value ?? '', controller.signal),
		)
			.then((reply) => {
				if (sequence !== mine) return;
				failure.value = null;
				// Either shape, because the simple one has to stay simple: a host that can
				// answer exhaustively should not have to wrap an array to say so.
				const rows = Array.isArray(reply) ? reply : reply.items;
				partial.value = Array.isArray(reply) ? false : reply.partial === true;
				engine.graftItems(rows);
			})
			/*
				── AND AN ABORT NEEDS NO CASE OF ITS OWN ───────────────────────────────
				A host that honours the signal rejects when it is aborted, which is the normal
				way for a search to end — the user typed another letter — and must not put an
				`AbortError` on screen once per word.

				There WAS an `if (controller.signal.aborted) return` here for that, and it was
				unreachable: the only thing that aborts is `stop()`, which bumps the sequence
				first, so the line above has already returned. A mutation sweep is how that
				came out, and the guard is gone rather than left in looking load-bearing.
			*/
			.catch((error: unknown) => {
				if (sequence !== mine) return;
				failure.value = error instanceof Error ? error.message : String(error);
			})
			.finally(() => {
				if (sequence !== mine) return;
				busy.value = false;
				abort = null;
			});
	}

	/*
		`searchingBelow` is the gate and it already means "the toggle is on AND there is a
		query", so there is no second emptiness check on it here — one would be a guard that
		can never fire. @see useSortFilter.

		`settledQuery` is both the trigger and the text, so this fires once per typed WORD
		rather than once per letter, and the registry walk beside it is working from the same
		string. It can be empty while `searchingBelow` is true — for the 150ms after the first
		keystroke — and that pair is "the user has started typing and has not stopped", which
		is precisely the moment not to ask anybody anything.

		`currentFolderId` is a dependency because the scope is "here and below": walking into a
		folder with a search still in the box is a DIFFERENT question, and the answer to the
		old one is now wrong rather than merely stale.
	*/
	watch(
		() => [
			config.value.searchLoader,
			sortFilter.searchingBelow.value,
			sortFilter.settledQuery.value,
			navigation.currentFolderId.value,
		] as const,
		([loader, below, query]) => {
			stop();
			failure.value = null;
			/*
				Cleared with the search rather than on the next answer: a strip reading "of at
				least 300" about a query nobody is running any more is the same stale claim
				the flag exists to prevent.
			*/
			partial.value = false;
			if (!loader || !below || query.length === 0) return;
			ask(loader, query);
		},
		{ immediate: true },
	);

	// A browser can be unmounted with a search in flight — a picker is a modal, and closing it
	// is the single most likely moment for that. The host's walk should hear about it.
	onScopeDispose(stop);

	return { busy, failure, partial };
}
