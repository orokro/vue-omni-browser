import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { getDescendantIds } from '../src/utils/treeUtils';
import { useSortFilter } from '../src/core/useSortFilter';
import { useVobEngine } from '../src/core/useVobEngine';
import type { VobConfig, VobDataSpec, VobFlatItemInput, VobItem } from '../src/types';

/**
 * Searching under a folder rather than only in it.
 *
 * ── THE PROP WAS DECLARED FOR A LONG TIME AND READ BY NOTHING ───────────────────────
 * Which is the thing worth remembering about this file: `recursiveSearch` was plumbed
 * end-to-end on the API surface, documented as "across every item in the registry", and had
 * no effect whatsoever. A toggle that does nothing is worse than an absent one, because the
 * user concludes the search is broken rather than that the feature is missing.
 *
 * So what is asserted here is the two halves that could each be silently wrong: the WALK,
 * which has to reach every depth and cannot hang on a registry that loops, and the SCOPE,
 * which has to be off unless somebody is actually searching.
 */

const item = (id: string, parentId: string | null = null): VobFlatItemInput =>
	({ id, name: id, type: 'file', parentId }) as VobFlatItemInput;

function registryOf(...items: VobFlatItemInput[]): Map<string, VobItem> {
	return new Map(items.map((i) => [i.id, i as VobItem]));
}

/**
 *     kits/                drums/
 *       808/                 kick.wav
 *         kick.wav
 *         snare.wav
 *       909/
 *         kick.wav
 */
function tree(): Map<string, VobItem> {
	return registryOf(
		item('kits'),
		item('kits/808', 'kits'),
		item('kits/808/kick.wav', 'kits/808'),
		item('kits/808/snare.wav', 'kits/808'),
		item('kits/909', 'kits'),
		item('kits/909/kick.wav', 'kits/909'),
		item('drums'),
		item('drums/kick.wav', 'drums'),
	);
}

describe('everything beneath a folder', () => {

	it('reaches every depth, not just the next one', () => {
		expect(getDescendantIds('kits', tree())).toEqual([
			'kits/808', 'kits/909',
			'kits/808/kick.wav', 'kits/808/snare.wav', 'kits/909/kick.wav',
		]);
	});

	/*
		Breadth-first, and it is the order somebody READS. The nearest matches come first, so
		the common case — the file is in this folder or the next one down — looks like it was
		found immediately rather than after a descent into an unrelated branch.
	*/
	it('nearest first', () => {
		const ids = getDescendantIds('kits', tree());
		expect(ids.indexOf('kits/909')).toBeLessThan(ids.indexOf('kits/808/kick.wav'));
	});

	it('is the whole registry from the root', () => {
		// Which is the "search the whole library" the prop used to promise — the degenerate
		// case of this one rather than a second behaviour.
		expect(getDescendantIds(null, tree())).toHaveLength(8);
	});

	it('answers nothing for a leaf, and for a folder that is not there', () => {
		expect(getDescendantIds('drums/kick.wav', tree())).toEqual([]);
		expect(getDescendantIds('nowhere', tree())).toEqual([]);
	});

	/*
		── A CYCLE IS A HANG, NOT A WRONG LIST ─────────────────────────────────────────
		Nothing in the engine builds one. A registry is built from HOST data, and "nothing in
		the engine" is not the same as "nothing": the failure mode is a browser that stops
		responding while drawing a folder, which is the one class of bug a user cannot work
		around or report usefully.
	*/
	it('does not hang on a registry that loops', () => {
		const looped = registryOf(
			item('a', 'b'),
			item('b', 'a'),
			item('top'),
			item('top/one', 'top'),
		);
		expect(getDescendantIds('top', looped)).toEqual(['top/one']);
		expect(getDescendantIds('a', looped)).toEqual(['b', 'a']);
	});
});

/**
 * ── THE SHAPE OF THE WALK, NOT ITS SPEED ────────────────────────────────────────────
 * The first version of `getDescendantIds` called `getChildIds` once per node, and
 * `getChildIds` scans the whole registry. Quadratic, inside a `computed` that re-runs on
 * every keystroke in up to four views at once. It shipped (c604) and the report was the only
 * one that bug can produce: *"just crashes when I try to use it, freeze the app."*
 *
 * A timing assertion would be the obvious guard and the wrong one — it passes or fails by how
 * busy the machine is. What is actually being promised is structural: the registry is read
 * ONCE, into an index, and the walk reads the index. So that is what is counted. A rewrite
 * that reaches for the registry per node fails this whatever the clock says.
 */
class CountingMap<K, V> extends Map<K, V> {
	reads = 0;
	override [Symbol.iterator](): MapIterator<[K, V]> {
		this.reads++;
		return super[Symbol.iterator]();
	}
	override entries(): MapIterator<[K, V]> { this.reads++; return super.entries(); }
	override values(): MapIterator<V> { this.reads++; return super.values(); }
	override keys(): MapIterator<K> { this.reads++; return super.keys(); }
}

describe('the walk reads the registry once', () => {

	/** Three levels, so a per-node scan would be unmistakable: 1 read vs. dozens. */
	function counted(): CountingMap<string, VobItem> {
		const m = new CountingMap<string, VobItem>();
		for (const [id, one] of tree()) m.set(id, one);
		m.reads = 0;
		return m;
	}

	it('once, not once per node', () => {
		const registry = counted();
		expect(getDescendantIds('kits', registry)).toHaveLength(5);
		expect(registry.reads).toBe(1);
	});

	it('and once from the root, where the walk is the whole registry', () => {
		const registry = counted();
		expect(getDescendantIds(null, registry)).toHaveLength(8);
		expect(registry.reads).toBe(1);
	});

	/*
		And the other half of what went wrong: a tree the size of one real SFZ import — four
		hundred recordings is ordinary — used to take a second per keystroke. The budget here
		is loose on purpose. It is not a benchmark; it is the difference between "fast" and
		"the window stopped responding", which is two orders of magnitude and survives a
		loaded machine.
	*/
	it('and a project-sized tree is not a freeze', () => {
		const big = new Map<string, VobItem>();
		big.set('root', item('root') as VobItem);
		for (let f = 0; f < 60; f++) {
			const folder = `root/f${f}`;
			big.set(folder, item(folder, 'root') as VobItem);
			for (let i = 0; i < 75; i++) {
				const sub = `${folder}/s${i}`;
				big.set(sub, item(sub, folder) as VobItem);
				big.set(`${sub}/x.wav`, item(`${sub}/x.wav`, sub) as VobItem);
			}
		}
		expect(big.size).toBe(9061);

		const started = performance.now();
		expect(getDescendantIds('root', big)).toHaveLength(9060);
		expect(performance.now() - started).toBeLessThan(250);
	});
});

describe('when a view should be drawing a deep list', () => {

	const rig = () => useSortFilter();

	it('is nothing until both the toggle and a query are there', () => {
		const sf = rig();
		expect(sf.searchingBelow.value).toBe(false);

		sf.setSearchQuery('kick');
		expect(sf.searchingBelow.value).toBe(false);

		sf.setRecursiveSearch(true);
		expect(sf.searchingBelow.value).toBe(true);
	});

	/*
		Recursion with nothing to match is a folder with its whole subtree poured into it —
		not a view anybody asked for, and the expensive one on a large tree. So an emptied
		search box puts the browser back in the folder it is in, with the toggle still on.
	*/
	it('and goes off again when the query is cleared, toggle and all', () => {
		const sf = rig();
		sf.setRecursiveSearch(true);
		sf.setSearchQuery('kick');
		expect(sf.searchingBelow.value).toBe(true);

		sf.setSearchQuery('   ');
		expect(sf.searchingBelow.value).toBe(false);
		expect(sf.recursiveSearch.value).toBe(true);
	});

	it('and the toggle alone turns it off without losing the query', () => {
		const sf = rig();
		sf.setRecursiveSearch(true);
		sf.setSearchQuery('kick');
		sf.setRecursiveSearch(false);
		expect(sf.searchingBelow.value).toBe(false);
		expect(sf.searchQuery.value).toBe('kick');
	});
});

describe('a deep walk obeys the same visibility rules as a shallow one', () => {

	/*
		── BECAUSE IT IS A SECOND ACCESSOR OVER THE SAME REGISTRY ──────────────────────
		`showHidden` and the host's `itemFilter` are what the engine promises about every row
		a view can see. A deep walk that forgot either would make a file reappear two folders
		down because a search reached it by another route — the assets browser's in-use lens
		is exactly that filter, and a user who has asked to see only unused files has not
		asked to see the others when they type.

		Asserted here rather than in a probe because the only `itemFilter` in the application
		is that lens, and the page it lives on seeds a document that references nothing — so
		on that fixture the lens excludes nothing and a probe would pass either way.
	*/
	function engineOver(items: VobFlatItemInput[], config: Partial<VobConfig> = {}) {
		return useVobEngine(
			ref({ dataMode: 'flat', ...config } as VobConfig),
			ref({ types: [{ slug: 'file', label: 'File' }] } as VobDataSpec),
			ref(items),
		);
	}

	const NESTED: VobFlatItemInput[] = [
		item('kits'),
		item('kits/808', 'kits'),
		item('kits/808/kick.wav', 'kits/808'),
		{ ...item('kits/808/.hidden', 'kits/808'), hidden: true } as VobFlatItemInput,
		{ ...item('kits/.secret', 'kits'), hidden: true } as VobFlatItemInput,
	];

	it('hides what is hidden, at every depth', () => {
		const engine = engineOver(NESTED);
		expect(engine.getChildren('kits').map((i) => i.id)).toEqual(['kits/808']);
		expect(engine.getDescendants('kits').map((i) => i.id))
			.toEqual(['kits/808', 'kits/808/kick.wav']);
	});

	it('unless the host asked for them, at every depth', () => {
		const engine = engineOver(NESTED, { showHidden: true });
		expect(engine.getDescendants('kits')).toHaveLength(4);
	});

	it('and honours the host’s own filter two folders down', () => {
		const engine = engineOver(NESTED, {
			itemFilter: (one: VobItem) => !one.id.endsWith('kick.wav'),
		});
		expect(engine.getDescendants('kits').map((i) => i.id)).toEqual(['kits/808']);
	});
});
