import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { mergeChildren, getChildIds } from '../src/utils/treeUtils';
import { useDataLoader } from '../src/core/useDataLoader';
import type { VobConfig, VobFlatItemInput, VobItem } from '../src/types';
import type { VobEngine } from '../src/core/useVobEngine';
import type { VobNavigation } from '../src/core/useNavigation';

/**
 * Lazy per-folder loading.
 *
 * ── WHAT IS WORTH TESTING ───────────────────────────────────────────────────────────
 * Not that it calls the loader. The three things that can be wrong here all look like the
 * browser working:
 *
 *   a merge that rebuilds instead of merging — the ancestors vanish, so the breadcrumb and
 *   the Up button are gone and the user is stranded in a folder with no way out;
 *
 *   a cache that never invalidates, or one that never hits — the first makes Refresh a
 *   no-op, the second makes every Up-then-down a disk read;
 *
 *   and a stale reply landing last, which is the one that only happens on a slow disk and
 *   to a user clicking faster than the probe ever will.
 */

const item = (id: string, parentId: string | null = null): VobFlatItemInput =>
	({ id, name: id, type: 'file', parentId }) as VobFlatItemInput;

function registryOf(...items: VobFlatItemInput[]): Map<string, VobItem> {
	return new Map(items.map((i) => [i.id, i as VobItem]));
}

describe('mergeChildren', () => {

	it('replaces one folder\'s children and leaves everything else', () => {
		const before = registryOf(item('kits'), item('kits/a', 'kits'), item('other'));
		const after = mergeChildren(before, 'kits', [item('kits/b', 'kits')]);

		expect(getChildIds('kits', after)).toEqual(['kits/b']);
		// The ancestors are the breadcrumb and the Up button. A rebuild would strand the user.
		expect(after.has('kits')).toBe(true);
		expect(after.has('other')).toBe(true);
	});

	it('lists the roots when the parent is null', () => {
		const after = mergeChildren(new Map(), null, [item('C:'), item('D:')]);
		expect(getChildIds(null, after)).toEqual(['C:', 'D:']);
	});

	/**
	 * A folder deleted between two listings must not leave its contents behind, reachable by
	 * a path that no longer exists.
	 */
	it('a child that went takes its subtree with it', () => {
		const before = registryOf(
			item('kits'), item('kits/old', 'kits'), item('kits/old/deep', 'kits/old'),
		);
		const after = mergeChildren(before, 'kits', []);
		expect(after.has('kits/old')).toBe(false);
		expect(after.has('kits/old/deep')).toBe(false);
	});

	/**
	 * And one that is still there keeps its own. Re-listing a parent says nothing about what
	 * is under its children, and dropping them would make every Up-then-down a reload.
	 */
	it('a child that stayed keeps its loaded subtree', () => {
		const before = registryOf(
			item('kits'), item('kits/sub', 'kits'), item('kits/sub/deep', 'kits/sub'),
		);
		const after = mergeChildren(before, 'kits', [item('kits/sub', 'kits')]);
		expect(after.has('kits/sub/deep')).toBe(true);
	});

	it('answers with a new map, because the registry is a shallowRef', () => {
		const before = registryOf(item('a'));
		expect(mergeChildren(before, null, [item('a')])).not.toBe(before);
	});
});

// -- the composable ------------------------------------------------------------------------

/** Just enough engine and navigation to drive the loader, and to see what it merged. */
function harness(loader?: VobConfig['dataLoader']) {
	const merged: { parentId: string | null; items: VobFlatItemInput[] }[] = [];
	const pathIds = ref<string[]>([]);
	const config = ref({ dataLoader: loader } as VobConfig);

	const engine = {
		putChildren: (parentId: string | null, items: VobFlatItemInput[]) =>
			merged.push({ parentId, items }),
	} as unknown as VobEngine;

	const navigation = {
		currentPathIds: pathIds,
		currentFolderId: ref(null),
	} as unknown as VobNavigation;

	return { merged, pathIds, config, engine, navigation };
}

const settle = async (): Promise<void> => { await nextTick(); await Promise.resolve(); await Promise.resolve(); };

describe('useDataLoader', () => {

	it('does nothing at all without a loader configured', async () => {
		const h = harness(undefined);
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await settle();
		expect(h.merged).toEqual([]);
		expect(loading.busy.value).toBe(false);
	});

	it('loads the roots on mount, asking with an empty string', async () => {
		const loader = vi.fn(async () => [item('C:')]);
		const h = harness(loader);
		useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		// `''` and not the internal sentinel: `(path: string)` is the published signature, and
		// `if (!path) return roots()` is the obvious reading of it.
		expect(loader).toHaveBeenCalledWith('');
		expect(h.merged).toEqual([{ parentId: null, items: [item('C:')] }]);
	});

	it('loads every folder on the path, not only the open one', async () => {
		// A deep link, or a Back that jumps several levels: the breadcrumb is built from the
		// ancestors, and a column with nothing in it cannot be clicked back into.
		const loader = vi.fn(async (_path: string): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		h.pathIds.value = ['C:', 'C:/Users'];
		await settle();

		expect(loader.mock.calls.map((c) => c[0])).toEqual(['', 'C:', 'C:/Users']);
	});

	it('loads a folder once, however often it is visited', async () => {
		const loader = vi.fn(async (_path: string): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		h.pathIds.value = ['C:'];
		await settle();
		h.pathIds.value = [];
		await settle();
		h.pathIds.value = ['C:'];
		await settle();

		expect(loader.mock.calls.map((c) => c[0])).toEqual(['', 'C:']);
	});

	it('reads it again after an invalidate, which is what Refresh is', async () => {
		const loader = vi.fn(async (_path: string): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		loading.invalidate(null);
		loading.ensure(null);
		await settle();

		expect(loader.mock.calls).toHaveLength(2);
	});

	it('invalidateAll forgets every folder', async () => {
		const loader = vi.fn(async (_path: string): Promise<VobFlatItemInput[]> => []);
		const h = harness(loader);
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await settle();
		h.pathIds.value = ['C:'];
		await settle();

		loading.invalidateAll();
		loading.ensure(null);
		loading.ensure('C:');
		await settle();

		expect(loader.mock.calls.map((c) => c[0])).toEqual(['', 'C:', '', 'C:']);
	});

	it('is busy while reading and not afterwards', async () => {
		let release!: (items: VobFlatItemInput[]) => void;
		const h = harness(() => new Promise((resolve) => { release = resolve; }));
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await nextTick();

		expect(loading.busy.value).toBe(true);
		release([]);
		await settle();
		expect(loading.busy.value).toBe(false);
	});

	/**
	 * ── THE STALE REPLY ────────────────────────────────────────────────────────────
	 * Click through folders faster than the disk answers and the replies can land in any
	 * order. Only the latest request for a folder may be merged — otherwise a slow listing of
	 * the folder you have left arrives after the fast one you are in, and silently replaces
	 * it with contents from somewhere else.
	 */
	it('drops a reply that has been overtaken', async () => {
		const pending: ((items: VobFlatItemInput[]) => void)[] = [];
		const h = harness(() => new Promise((resolve) => pending.push(resolve)));
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await nextTick();

		loading.invalidate(null);
		loading.ensure(null);          // a second request for the same folder
		await nextTick();
		expect(pending).toHaveLength(2);

		pending[1]!([item('new')]);    // the later one answers first
		await settle();
		pending[0]!([item('stale')]);  // the earlier one answers second
		await settle();

		expect(h.merged.map((m) => m.items[0]!.id)).toEqual(['new']);
	});

	it('reports a rejection as a sentence rather than throwing at the navigation', async () => {
		const h = harness(async () => { throw new Error('EACCES: permission denied'); });
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		expect(loading.failure.value).toContain('permission denied');
		expect(loading.busy.value).toBe(false);
		expect(h.merged).toEqual([]);
	});

	it('does not cache a failure, so a retry is one refresh away', async () => {
		let fail = true;
		const loader = vi.fn(async () => {
			if (fail) throw new Error('nope');
			return [item('ok')];
		});
		const h = harness(loader);
		const loading = useDataLoader(h.config, h.engine, h.navigation);
		await settle();

		fail = false;
		loading.ensure(null);
		await settle();

		expect(h.merged).toHaveLength(1);
		expect(loading.failure.value).toBeNull();
	});
});
