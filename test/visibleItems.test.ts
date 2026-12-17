import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useSortFilter } from '../src/core/useSortFilter';
import { useVisibleItems, DEFAULT_SEARCH_LIMIT } from '../src/core/useVisibleItems';
import { useVobEngine } from '../src/core/useVobEngine';
import type { VobConfig, VobDataSpec, VobFlatItemInput, VobItem } from '../src/types';
import type { VobNavigation } from '../src/core/useNavigation';

/**
 * What is on screen, and what it costs to work it out.
 *
 * ── THE MEASUREMENT THIS FILE EXISTS BECAUSE OF ─────────────────────────────────────
 * Greg, on a library of 11,192 files in 248 folders: *"searching still locks up, but it does
 * eventually complete… the first key stroke locks up."* Turning a recursive search on there
 * blocked the main thread for **5,045ms without yielding once**, and the decisive measurement
 * was varying only the number of MATCHES at a fixed registry size: 1 row 63ms, 1,111 rows
 * 310ms, 11,192 rows 4,325ms. The walk, filter and sort are about 45ms of that; the rest is
 * DOM, at roughly 0.38ms a row, in views that do not virtualise.
 *
 * So two things are asserted here, and they are the two that moved it:
 *
 *   the CAP, which is the only lever on the 4,280ms of rendering, and which must report what
 *   it cut or it is a list that has lied about somebody's library;
 *
 *   and the SETTLED QUERY, so that `k`, `ki` and `kic` do not each pay for a pass — Greg
 *   again: *"while typing, like 'kick' letter k, ki, kic dont need to be computed further."*
 *
 * And one that was never covered at all: the SORT. `compareValues` built an
 * `Intl.Collator` on every comparison and now reuses one — 43.5ms to 2.3ms over 9,000 names —
 * and there was no test of the ordering it produces, so the swap would have been silent either
 * way it went.
 */

const SPEC = {
	types: [
		{ slug: 'folder', label: 'Folder', hasChildren: true },
		{ slug: 'file', label: 'File' },
	],
	columns: [{ key: 'name', label: 'Name', sortable: true }],
} as VobDataSpec;

const row = (
	id: string, name: string, parentId: string | null = null, type = 'file',
): VobFlatItemInput => ({ id, name, type, parentId }) as VobFlatItemInput;

describe('the sort, which the collator change could have broken quietly', () => {

	const sorted = (items: VobFlatItemInput[]): string[] =>
		useSortFilter().applyToItems(items as VobItem[], SPEC).map((i) => i.name);

	it('puts folders before files, whatever their names', () => {
		expect(sorted([
			row('a', 'zebra', null, 'folder'),
			row('b', 'apple'),
			row('c', 'alpha', null, 'folder'),
		])).toEqual(['alpha', 'zebra', 'apple']);
	});

	/*
		`numeric: true`, which is the whole reason this is a collator and not `<`. A sample
		library is full of numbered takes, and `take 10` before `take 2` is the ordering every
		file manager stopped doing twenty years ago.
	*/
	it('counts numbers as numbers', () => {
		expect(sorted([row('a', 'take 10'), row('b', 'take 2'), row('c', 'take 1')]))
			.toEqual(['take 1', 'take 2', 'take 10']);
	});

	/*
		And `sensitivity: 'base'`, which is the other half: a library is full of names somebody
		typed, and ASCII order puts `Éclair` after `zebra`.
	*/
	it('sorts accented names where a reader expects them', () => {
		const names = sorted([row('a', 'zebra'), row('b', 'Éclair'), row('c', 'apple')]);
		expect(names.indexOf('Éclair')).toBeLessThan(names.indexOf('zebra'));
	});

	it('and ignores case rather than grouping by it', () => {
		expect(sorted([row('a', 'beta'), row('b', 'Alpha'), row('c', 'gamma')]))
			.toEqual(['Alpha', 'beta', 'gamma']);
	});

	it('filters by name, case-insensitively', () => {
		const sf = useSortFilter();
		sf.setSearchQuery('KICK');
		expect(sf.applyToItems(
			[row('a', 'kick.wav'), row('b', 'snare.wav')] as VobItem[], SPEC,
		).map((i) => i.name)).toEqual(['kick.wav']);
	});

	/*
		── AND THE CALLER MAY SUPPLY THE QUERY ─────────────────────────────────────────
		Which the deep path does, because it runs on `settledQuery`. Filtering by one query a
		list that was WALKED for another would put a mixture of the two in front of the user.
	*/
	it('or by a query the caller hands it instead', () => {
		const sf = useSortFilter();
		sf.setSearchQuery('kick');
		expect(sf.applyToItems(
			[row('a', 'kick.wav'), row('b', 'snare.wav')] as VobItem[], SPEC, 'snare',
		).map((i) => i.name)).toEqual(['snare.wav']);
	});
});

describe('the settled query', () => {

	beforeEach(() => { vi.useFakeTimers(); });
	afterEach(() => { vi.useRealTimers(); });

	const rig = () => {
		const scope = effectScope();
		return { sf: scope.run(() => useSortFilter())!, scope };
	};

	const tick = async (ms: number): Promise<void> => {
		await nextTick();
		vi.advanceTimersByTime(ms);
		await nextTick();
	};

	it('lags the typing', async () => {
		const { sf } = rig();
		sf.setSearchQuery('kick');
		await nextTick();
		expect(sf.settledQuery.value).toBe('');

		await tick(200);
		expect(sf.settledQuery.value).toBe('kick');
	});

	/*
		Greg's point exactly: *"while typing, like 'kick' letter k, ki, kic dont need to be
		computed further."* Six letters, one value, and on his library that is one 128ms pass
		instead of six four-second ones.
	*/
	it('and a word typed a letter at a time settles once, on the word', async () => {
		const { sf } = rig();
		const seen: string[] = [];
		for (const q of ['k', 'ki', 'kic', 'kick']) {
			sf.setSearchQuery(q);
			await tick(40);
			seen.push(sf.settledQuery.value);
		}
		expect(seen).toEqual(['', '', '', '']);

		await tick(200);
		expect(sf.settledQuery.value).toBe('kick');
	});

	it('trimmed, because that is what the deep path matches on', async () => {
		const { sf } = rig();
		sf.setSearchQuery('  kick  ');
		await tick(200);
		expect(sf.settledQuery.value).toBe('kick');
	});

	/*
		── EMPTYING IS IMMEDIATE, AND IT IS NOT AN INCONSISTENCY ───────────────────────
		Clearing the box can only ever shorten the list, so it is cheap by definition — and it
		is the gesture somebody uses to escape a search that is being slow, which is the worst
		possible moment to make them wait 150ms for it.
	*/
	it('but empties at once, with no wait', async () => {
		const { sf } = rig();
		sf.setSearchQuery('kick');
		await tick(200);
		expect(sf.settledQuery.value).toBe('kick');

		sf.setSearchQuery('');
		await nextTick();
		expect(sf.settledQuery.value).toBe('');
	});

	it('and whitespace counts as empty for that', async () => {
		const { sf } = rig();
		sf.setSearchQuery('kick');
		await tick(200);
		sf.setSearchQuery('   ');
		await nextTick();
		expect(sf.settledQuery.value).toBe('');
	});

	it('and a pending settle is dropped when the browser goes away', async () => {
		const { sf, scope } = rig();
		sf.setSearchQuery('kick');
		await nextTick();
		scope.stop();
		await tick(400);
		expect(sf.settledQuery.value).toBe('');
	});
});

describe('what is on screen', () => {

	beforeEach(() => { vi.useFakeTimers(); });
	afterEach(() => { vi.useRealTimers(); });

	/**
	 *     kits/
	 *       808/   kick 1.wav … kick N.wav
	 *     drums/   snare.wav
	 */
	function library(deep: number): VobFlatItemInput[] {
		const out = [
			row('kits', 'kits', null, 'folder'),
			row('kits/808', '808', 'kits', 'folder'),
			row('drums', 'drums', null, 'folder'),
			row('drums/snare.wav', 'snare.wav', 'drums'),
			row('kits/here.wav', 'kick here.wav', 'kits'),
		];
		for (let i = 0; i < deep; i++) {
			out.push(row(`kits/808/k${i}`, `kick ${i}.wav`, 'kits/808'));
		}
		return out;
	}

	function rig(deep: number, config: Partial<VobConfig> = {}) {
		const folder = ref<string | null>('kits');
		const scope = effectScope();
		const built = scope.run(() => {
			const sf = useSortFilter();
			const engine = useVobEngine(
				ref({ dataMode: 'flat', ...config } as VobConfig), ref(SPEC), ref(library(deep)),
			);
			const visible = useVisibleItems(
				ref({ dataMode: 'flat', ...config } as VobConfig),
				ref(SPEC),
				engine,
				{ currentFolderId: folder, currentPathIds: ref([]) } as unknown as VobNavigation,
				sf,
			);
			return { sf, engine, visible };
		})!;
		return { ...built, folder, scope };
	}

	/** Type, and let the settle fire. */
	async function searchFor(r: ReturnType<typeof rig>, query: string): Promise<void> {
		r.sf.setRecursiveSearch(true);
		r.sf.setSearchQuery(query);
		await nextTick();
		vi.advanceTimersByTime(200);
		await nextTick();
	}

	it('is the folder’s own children when nothing is being searched', () => {
		const r = rig(5);
		expect(r.visible.items.value.map((i) => i.name)).toEqual(['808', 'kick here.wav']);
		expect(r.visible.capped.value).toBe(false);
	});

	it('and everything beneath it when something is', async () => {
		const r = rig(3);
		await searchFor(r, 'kick');
		expect(r.visible.items.value.map((i) => i.name))
			// Sorted, so the numbered takes come before `here` — @see the collator block above.
			.toEqual(['kick 0.wav', 'kick 1.wav', 'kick 2.wav', 'kick here.wav']);
		expect(r.visible.total.value).toBe(4);
		expect(r.visible.capped.value).toBe(false);
	});

	/*
		── THE CAP, WHICH IS THE WHOLE POINT ──────────────────────────────────────────
		At 0.38ms of DOM per row, eleven thousand matches is four seconds of blocked main
		thread and no view here virtualises. @see VobConfig.searchLimit.
	*/
	it('capped, when a search matches more than a view can draw', async () => {
		const r = rig(50, { searchLimit: 10 });
		await searchFor(r, 'kick');

		expect(r.visible.items.value).toHaveLength(10);
		// The count is the uncapped one, because it is what tells somebody to narrow the query.
		expect(r.visible.total.value).toBe(51);
		expect(r.visible.capped.value).toBe(true);
	});

	it('and not reported as capped when it fitted exactly', async () => {
		const r = rig(9, { searchLimit: 10 });
		await searchFor(r, 'kick');
		expect(r.visible.items.value).toHaveLength(10);
		expect(r.visible.capped.value).toBe(false);
	});

	it('with a default for a host that has not thought about it', async () => {
		const r = rig(DEFAULT_SEARCH_LIMIT + 20);
		await searchFor(r, 'kick');
		expect(r.visible.items.value).toHaveLength(DEFAULT_SEARCH_LIMIT);
		expect(r.visible.capped.value).toBe(true);
	});

	it('and no cap at all when the host asks for none', async () => {
		const r = rig(400, { searchLimit: 0 });
		await searchFor(r, 'kick');
		expect(r.visible.items.value).toHaveLength(401);
		expect(r.visible.capped.value).toBe(false);
	});

	/*
		── A SHALLOW LISTING IS NOT CAPPED, ON PURPOSE ─────────────────────────────────
		Hiding files that are IN the folder somebody is looking at is a different and much
		worse thing than capping a search, which is why this is scoped to the deep list. A
		folder that itself holds eleven thousand files still costs ~4.7s to open, measured —
		and the honest fix for that is virtualising the views, not a cap.
	*/
	it('a folder you are standing in is never cut', () => {
		const r = rig(5, { searchLimit: 2 });
		r.folder.value = 'kits/808';
		expect(r.visible.items.value).toHaveLength(5);
		expect(r.visible.capped.value).toBe(false);
	});

	/*
		A folder with a subfolder under it, not a leaf one — `kits` holds `808` and one file,
		and `808` holds the rest. A leaf would make this pass whether `childrenOf` listed the
		children or walked the whole subtree, which is how it first read: vacuously.
	*/
	it('and neither is a column view ancestor, which also lists only its own', () => {
		const r = rig(5, { searchLimit: 2 });
		expect(r.visible.childrenOf('kits').map((i) => i.name))
			.toEqual(['808', 'kick here.wav']);
	});

	/*
		── THE 150ms GAP SHOWS THE FOLDER, NOT AN EMPTY LIST ───────────────────────────
		`searchingBelow` goes true on the first keystroke and `settledQuery` is still empty
		for 150ms after it. Answering nothing in that window would blank the list and refill
		it — a flash on every word typed. So it falls through to the folder's own children,
		filtered by what has actually been typed: narrowing is instant, and the deep results
		arrive into it.
	*/
	it('shows this folder, narrowed, while the typing is still settling', async () => {
		const r = rig(3);
		r.sf.setRecursiveSearch(true);
		r.sf.setSearchQuery('kick');
		await nextTick();

		expect(r.sf.searchingBelow.value).toBe(true);
		expect(r.sf.settledQuery.value).toBe('');
		expect(r.visible.items.value.map((i) => i.name)).toEqual(['kick here.wav']);
	});

	/*
		And the deep list is filtered by the query it was WALKED for. Between the two a user
		has typed more letters, and filtering the settled result by the live query would show
		them a list narrowed by one query and gathered for another.
	*/
	it('and the deep list stays on one query', async () => {
		const r = rig(3);
		await searchFor(r, 'kick');
		expect(r.visible.items.value).toHaveLength(4);

		// Typed, not yet settled: the deep answer still stands rather than being re-filtered.
		r.sf.setSearchQuery('kick 1');
		await nextTick();
		expect(r.visible.items.value.map((i) => i.name))
			// Sorted, so the numbered takes come before `here` — @see the collator block above.
			.toEqual(['kick 0.wav', 'kick 1.wav', 'kick 2.wav', 'kick here.wav']);

		vi.advanceTimersByTime(200);
		await nextTick();
		expect(r.visible.items.value.map((i) => i.name)).toEqual(['kick 1.wav']);
	});

	it('is the folder again when the toggle goes off', async () => {
		const r = rig(3);
		await searchFor(r, 'kick');
		r.sf.setRecursiveSearch(false);
		await nextTick();
		expect(r.visible.items.value.map((i) => i.name)).toEqual(['kick here.wav']);
	});
});
