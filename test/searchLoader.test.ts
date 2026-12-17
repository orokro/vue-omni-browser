import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { graftItems, getChildIds, getDescendantIds } from '../src/utils/treeUtils';
import { useSearchLoader } from '../src/core/useSearchLoader';
import { useSortFilter } from '../src/core/useSortFilter';
import { useVobEngine } from '../src/core/useVobEngine';
import type { VobConfig, VobDataSpec, VobFlatItemInput, VobItem } from '../src/types';
import type { VobEngine } from '../src/core/useVobEngine';
import type { VobNavigation } from '../src/core/useNavigation';

/**
 * Letting the host answer a deep search.
 *
 * ── WHAT IS WORTH TESTING, AND WHAT IS NOT ──────────────────────────────────────────
 * Not that it calls the loader. Four things here can be wrong while looking exactly like a
 * working browser:
 *
 *   a graft that behaves like a LISTING — `mergeChildren`'s rule is that a child which did
 *   not arrive is gone, and a search mentions almost nothing, so the wrong rule here empties
 *   most of the registry on the first keystroke;
 *
 *   an orphaned reply — a host that returns matches without the folders above them produces
 *   rows attached to nothing, which draw as an empty result and read as "nothing matched";
 *
 *   a stale reply landing last, which only happens when the source is slower than the typing
 *   and so never on the machine it was written on;
 *
 *   and a search that is asked when it should not be — with the toggle off, with an empty
 *   box, or four times for one word.
 */

const item = (id: string, parentId: string | null = null): VobFlatItemInput =>
	({ id, name: id, type: 'file', parentId }) as VobFlatItemInput;

function registryOf(...items: VobFlatItemInput[]): Map<string, VobItem> {
	return new Map(items.map((i) => [i.id, i as VobItem]));
}

describe('graftItems', () => {

	it('adds what arrived and keeps what was there', () => {
		const before = registryOf(item('kits'), item('kits/a', 'kits'));
		const after = graftItems(before, [item('kits/b', 'kits')]);
		expect(getChildIds('kits', after)).toEqual(['kits/a', 'kits/b']);
	});

	/**
	 * ── THE ONE RULE THAT SEPARATES IT FROM `mergeChildren` ────────────────────────
	 * A listing is told what a folder CONTAINS, so a child that did not arrive is a child
	 * that is gone. A search is told what MATCHED and says nothing whatsoever about the rest.
	 * Treating the second like the first deletes the registry one keystroke at a time.
	 */
	it('removes nothing, however little the reply mentions', () => {
		const before = registryOf(
			item('kits'), item('kits/808', 'kits'), item('kits/909', 'kits'), item('drums'),
		);
		const after = graftItems(before, [item('kits/808', 'kits')]);
		expect([...after.keys()].sort())
			.toEqual(['drums', 'kits', 'kits/808', 'kits/909']);
	});

	it('replaces a row it already had, rather than doubling it', () => {
		const before = registryOf({ ...item('a'), size: 1 } as VobFlatItemInput);
		const after = graftItems(before, [{ ...item('a'), size: 2 } as VobFlatItemInput]);
		expect(after.size).toBe(1);
		expect((after.get('a') as { size?: number }).size).toBe(2);
	});

	it('answers with a new map, because the registry is a shallowRef', () => {
		const before = registryOf(item('a'));
		expect(graftItems(before, [item('a')])).not.toBe(before);
	});

	/*
		── AN ORPHAN IS THE CONTRACT BEING MISUNDERSTOOD, SO IT IS NAMED ───────────────
		The registry is parent-linked and holds no paths: a row whose parent is neither
		present nor arriving is attached to nothing, so no walk reaches it and no view draws
		it. The symptom without this warning is an empty result that looks like a search which
		found nothing — a mistake with no thread to pull.
	*/
	it('warns, with a count, about rows whose parent is nowhere', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const after = graftItems(registryOf(item('kits')), [
			item('kits/808/kick.wav', 'kits/808'),
			item('kits/909/kick.wav', 'kits/909'),
		]);

		// They are still IN the map — dropping them would be a second silent failure.
		expect(after.size).toBe(3);
		// And unreachable, which is the thing the warning is about.
		expect(getDescendantIds('kits', after)).toEqual([]);

		expect(warn).toHaveBeenCalledTimes(1);
		expect(String(warn.mock.calls[0][0])).toContain('2 item(s)');
		warn.mockRestore();
	});

	it('and says nothing when the folders came with them', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const after = graftItems(registryOf(item('kits')), [
			item('kits/808', 'kits'),
			item('kits/808/kick.wav', 'kits/808'),
		]);
		expect(getDescendantIds('kits', after))
			.toEqual(['kits/808', 'kits/808/kick.wav']);
		expect(warn).not.toHaveBeenCalled();
		warn.mockRestore();
	});

	it('a root-level arrival is not an orphan', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		graftItems(new Map(), [item('C:'), item('D:')]);
		expect(warn).not.toHaveBeenCalled();
		warn.mockRestore();
	});
});

describe('the engine’s end of it', () => {

	function engineOver(items: VobFlatItemInput[]) {
		return useVobEngine(
			ref({ dataMode: 'flat' } as VobConfig),
			ref({ types: [{ slug: 'file', label: 'File' }] } as VobDataSpec),
			ref(items),
		);
	}

	it('grafts, and says the registry changed', () => {
		const engine = engineOver([item('kits')]);
		const before = engine.registryVersion.value;
		engine.graftItems([item('kits/808', 'kits')]);

		expect(engine.getChildren('kits').map((i) => i.id)).toEqual(['kits/808']);
		expect(engine.registryVersion.value).toBeGreaterThan(before);
	});

	/*
		── A SEARCH THAT FOUND NOTHING IS NOT A CHANGE ─────────────────────────────────
		`registryVersion` is what every list, caption and column in the browser is computed
		off. A search runs per keystroke and most of them match nothing, so bumping it for an
		empty reply would re-run the whole view on every letter typed — at exactly the moment
		the user is waiting for the one that did match.
	*/
	it('and does nothing whatsoever for an empty reply', () => {
		const engine = engineOver([item('kits')]);
		const before = engine.registryVersion.value;
		engine.graftItems([]);
		expect(engine.registryVersion.value).toBe(before);
	});
});

// -- the composable ------------------------------------------------------------------------

/**
 * Enough engine and navigation to drive it, and a REAL sort-filter.
 *
 * ── THE ONE PIECE THAT MUST NOT BE A STUB ───────────────────────────────────────────
 * `searchingBelow` is the decision under test: whether a search is asked at all. A stubbed
 * flag would be this file's own copy of that rule, and the test would pass with the real one
 * broken. So `useSortFilter` is the real thing and the test drives it through its setters,
 * which is what the component does.
 */
function harness(loader?: VobConfig['searchLoader']) {
	const grafted: VobFlatItemInput[][] = [];
	const folder = ref<string | null>(null);
	const config = ref({ searchLoader: loader } as VobConfig);
	const sortFilter = useSortFilter();

	const engine = {
		graftItems: (items: VobFlatItemInput[]) => grafted.push(items),
	} as unknown as VobEngine;

	const navigation = {
		currentFolderId: folder,
		currentPathIds: ref<string[]>([]),
	} as unknown as VobNavigation;

	const scope = effectScope();
	const loading = scope.run(
		() => useSearchLoader(config, engine, navigation, sortFilter),
	)!;

	return { grafted, folder, config, sortFilter, loading, scope };
}

/** Microtasks, then the debounce, then the microtasks the reply runs in. */
async function settle(): Promise<void> {
	await nextTick();
	vi.advanceTimersByTime(300);
	for (let i = 0; i < 6; i++) await Promise.resolve();
}

/** Both setters, in the order a person does them: toggle on, then type. */
function searchFor(h: ReturnType<typeof harness>, query: string): void {
	h.sortFilter.setRecursiveSearch(true);
	h.sortFilter.setSearchQuery(query);
}

/*
	The mocks below spell out `(query, under, signal)` rather than taking no arguments, because
	`vi.fn(async () => [])` infers an EMPTY tuple and every `mock.calls[0][n]` assertion in this
	file then stops compiling. Which is the typechecker being right: a loader that declares no
	parameters is not the thing the config asks for.
*/
describe('useSearchLoader', () => {

	beforeEach(() => { vi.useFakeTimers(); });
	afterEach(() => { vi.useRealTimers(); });

	it('does nothing at all without a loader configured', async () => {
		const h = harness(undefined);
		searchFor(h, 'kick');
		await settle();
		expect(h.grafted).toEqual([]);
		expect(h.loading.busy.value).toBe(false);
	});

	/*
		Both halves of `searchingBelow`, because either one alone being enough is a bug with a
		cost: a query with the toggle off would make every ordinary search hit the disk, and a
		toggle with an empty box would ask the host to walk the whole drive for nothing.
	*/
	it('is not asked for a query with the toggle off', async () => {
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		h.sortFilter.setSearchQuery('kick');
		await settle();
		expect(loader).not.toHaveBeenCalled();
	});

	it('nor for a toggle with nothing in the box', async () => {
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		h.sortFilter.setRecursiveSearch(true);
		await settle();
		h.sortFilter.setSearchQuery('   ');
		await settle();
		expect(loader).not.toHaveBeenCalled();
	});

	it('asks with the trimmed query, the folder, and a signal', async () => {
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		h.folder.value = 'C:/Users';
		searchFor(h, '  kick  ');
		await settle();

		expect(loader).toHaveBeenCalledTimes(1);
		expect(loader.mock.calls[0][0]).toBe('kick');
		expect(loader.mock.calls[0][1]).toBe('C:/Users');
		expect(loader.mock.calls[0][2]).toBeInstanceOf(AbortSignal);
	});

	// `''` and not null, which is the convention `dataLoader` set: a host writing
	// `if (!under) return searchEverything(q)` is the obvious reading of the signature.
	it('and with an empty string at the roots', async () => {
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		searchFor(h, 'kick');
		await settle();
		expect(loader.mock.calls[0][1]).toBe('');
	});

	/*
		"kick" is four keystrokes. Without this it is four walks of the user's disk, three of
		which nobody will ever see the answer to.
	*/
	it('asks once for a word somebody typed, with the whole word', async () => {
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		h.sortFilter.setRecursiveSearch(true);
		for (const q of ['k', 'ki', 'kic', 'kick']) {
			h.sortFilter.setSearchQuery(q);
			await nextTick();
			vi.advanceTimersByTime(40);
		}
		await settle();

		expect(loader).toHaveBeenCalledTimes(1);
		expect(loader.mock.calls[0][0]).toBe('kick');
	});

	it('grafts what came back', async () => {
		const h = harness(async () => [item('a/b', 'a')]);
		searchFor(h, 'b');
		await settle();
		expect(h.grafted).toEqual([[item('a/b', 'a')]]);
	});

	it('and re-asks when the user walks into another folder', async () => {
		// "Here and below" means a different folder is a different question, so the old
		// answer is wrong rather than merely incomplete.
		const loader = vi.fn(async (
			_q: string, _under: string, _signal: AbortSignal,
		): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		searchFor(h, 'kick');
		await settle();
		h.folder.value = 'drums';
		await settle();

		expect(loader.mock.calls.map((c) => c[1])).toEqual(['', 'drums']);
	});

	it('is busy while the host is answering, and not after', async () => {
		let release!: (items: VobFlatItemInput[]) => void;
		const h = harness(() => new Promise((resolve) => { release = resolve; }));
		searchFor(h, 'kick');
		await settle();

		expect(h.loading.busy.value).toBe(true);
		release([]);
		await settle();
		expect(h.loading.busy.value).toBe(false);
	});

	/**
	 * ── THE STALE REPLY ────────────────────────────────────────────────────────────
	 * Type faster than the source answers and the replies can land in any order. The one the
	 * user is waiting for is the LAST one asked, and an earlier answer arriving after it would
	 * replace the live results with the answer to a query that is no longer in the box.
	 */
	it('drops a reply the user has already typed past', async () => {
		const resolvers: ((items: VobFlatItemInput[]) => void)[] = [];
		const h = harness(() => new Promise((resolve) => { resolvers.push(resolve); }));

		searchFor(h, 'kick');
		await settle();
		h.sortFilter.setSearchQuery('snare');
		await settle();
		expect(resolvers).toHaveLength(2);

		// Second answers first, then the first one finally arrives.
		resolvers[1]([item('snare.wav', null)]);
		await settle();
		resolvers[0]([item('kick.wav', null)]);
		await settle();

		expect(h.grafted).toEqual([[item('snare.wav', null)]]);
	});

	/*
		── AND IT IS DROPPED WHETHER OR NOT THE HOST HONOURS THE SIGNAL ────────────────
		Aborting is a request, not a guarantee: a host that never reads the signal still
		resolves. So the sequence number is what actually protects the registry, and the
		signal is only how a cooperative host saves the work.
	*/
	it('including from a search the user turned off', async () => {
		const resolvers: ((items: VobFlatItemInput[]) => void)[] = [];
		const h = harness(() => new Promise((resolve) => { resolvers.push(resolve); }));
		searchFor(h, 'kick');
		await settle();

		h.sortFilter.setRecursiveSearch(false);
		await settle();
		resolvers[0]([item('kick.wav', null)]);
		await settle();

		expect(h.grafted).toEqual([]);
		expect(h.loading.busy.value).toBe(false);
	});

	it('aborts the previous search when another is asked', async () => {
		const signals: AbortSignal[] = [];
		const h = harness((_q, _under, signal) => {
			signals.push(signal);
			return new Promise(() => {});
		});
		searchFor(h, 'kick');
		await settle();
		h.sortFilter.setSearchQuery('snare');
		await settle();

		expect(signals).toHaveLength(2);
		expect(signals[0].aborted).toBe(true);
		expect(signals[1].aborted).toBe(false);
	});

	it('and when the browser goes away with one in flight', async () => {
		// A picker is a modal, and closing it is the likeliest moment for this.
		const signals: AbortSignal[] = [];
		const h = harness((_q, _under, signal) => {
			signals.push(signal);
			return new Promise(() => {});
		});
		searchFor(h, 'kick');
		await settle();

		h.scope.stop();
		expect(signals[0].aborted).toBe(true);
	});

	/*
		── A BOUNDED SEARCH HAS A BOUNDED ANSWER ───────────────────────────────────────
		The browser counts what it was handed and says "of 2000 matches", which is true of a
		registry walk and a lie about a host that stopped at two thousand — there may be fifty
		thousand, and the number on screen is the cap it hit, presented as a fact about the
		user's disk. So the host can say which it is. @see VobSearchReply.
	*/
	it('takes a bare array, which is the simple case and must stay simple', async () => {
		const h = harness(async () => [item('a/b', 'a')]);
		searchFor(h, 'b');
		await settle();
		expect(h.grafted).toEqual([[item('a/b', 'a')]]);
		expect(h.loading.partial.value).toBe(false);
	});

	it('or a reply that says the answer was cut short', async () => {
		const h = harness(async () => ({ items: [item('a/b', 'a')], partial: true }));
		searchFor(h, 'b');
		await settle();
		expect(h.grafted).toEqual([[item('a/b', 'a')]]);
		expect(h.loading.partial.value).toBe(true);
	});

	it('and a reply that says it was not', async () => {
		const h = harness(async () => ({ items: [item('a/b', 'a')], partial: false }));
		searchFor(h, 'b');
		await settle();
		expect(h.loading.partial.value).toBe(false);
	});

	/*
		Cleared with the search rather than on the next answer: a strip reading "of at least
		300" about a query nobody is running any more is the same stale claim the flag exists
		to prevent.
	*/
	it('and it stops claiming that when the search is called off', async () => {
		const h = harness(async () => ({ items: [], partial: true }));
		searchFor(h, 'b');
		await settle();
		expect(h.loading.partial.value).toBe(true);

		h.sortFilter.setRecursiveSearch(false);
		await settle();
		expect(h.loading.partial.value).toBe(false);
	});

	it('reports a failure as a sentence', async () => {
		const h = harness(async () => { throw new Error('EACCES: System Volume Information'); });
		searchFor(h, 'kick');
		await settle();
		expect(h.loading.failure.value).toBe('EACCES: System Volume Information');
	});

	/*
		A host that honours the signal rejects when it is aborted, which is the NORMAL way for
		a search to end — the user typed another letter. Reporting it would put an AbortError
		on screen once per word.
	*/
	it('but not an abort, which is what typing another letter looks like', async () => {
		const h = harness((_q, _under, signal) => new Promise((_resolve, reject) => {
			signal.addEventListener('abort', () => { reject(new Error('AbortError')); });
		}));
		searchFor(h, 'kick');
		await settle();
		h.sortFilter.setSearchQuery('snare');
		await settle();

		expect(h.loading.failure.value).toBe(null);
	});

	/*
		── AND IT CLEARS WHEN THERE IS NO SEARCH AT ALL ────────────────────────────────
		Not only when the next one succeeds. Turning the toggle off or emptying the box stops
		the searching, and nothing after that will ever clear the bar — so the browser would
		sit there reporting a failure in an operation that is no longer happening. Found by a
		mutation sweep: removing the watch's own clear left every other assertion green.
	*/
	it('and clears when the search is called off, with nothing to replace it', async () => {
		const h = harness(async () => { throw new Error('nope'); });
		searchFor(h, 'kick');
		await settle();
		expect(h.loading.failure.value).toBe('nope');

		h.sortFilter.setRecursiveSearch(false);
		await settle();
		expect(h.loading.failure.value).toBe(null);
	});

	it('and a failure clears when the next search is asked', async () => {
		let fail = true;
		const h = harness(async () => {
			if (fail) throw new Error('nope');
			return [];
		});
		searchFor(h, 'kick');
		await settle();
		expect(h.loading.failure.value).toBe('nope');

		fail = false;
		h.sortFilter.setSearchQuery('snare');
		await settle();
		expect(h.loading.failure.value).toBe(null);
	});
});
