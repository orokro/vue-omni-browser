import { describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';
import { useNavigation } from '../src/core/useNavigation';
import type { VobEngine } from '../src/core/useVobEngine';
import type { VobConfig, VobItem, VobPathHandler } from '../src/types';

/**
 * Resolving a path string, and the order it is resolved in.
 *
 * ── WHAT THIS IS FOR ────────────────────────────────────────────────────────────────
 * The path bar reads a `/`-delimited path of NAMES out of the registry, which answers exactly
 * one shape of question and cannot answer two others: a path in the host platform's spelling,
 * and a path into a folder a lazy source has not read yet. `config.pathHandlers` lets the
 * consumer answer those.
 *
 * The behaviour worth pinning is not that a handler is called — it is the ORDER, because that
 * is what makes the feature safe to add: our own parser first, so every path that already
 * worked still does and a handler cannot shadow the documented form; then the handlers, first
 * claim winning; then nothing happens, which is what the browser did before any of this and
 * is the floor a path nobody can read falls back to.
 */

/** Just enough engine: a registry to match names in, and the two refs navigation watches. */
function harness(config: Partial<VobConfig> = {}) {
	const registry = new Map<string, VobItem>([
		['kits', { id: 'kits', name: 'kits', type: 'folder', parentId: null } as VobItem],
		['kits/808', { id: 'kits/808', name: '808', type: 'folder', parentId: 'kits' } as VobItem],
	]);

	const engine = {
		registry: ref(registry),
		registryVersion: ref(0),
		repairPath: (ids: string[]) => ids,
	} as unknown as VobEngine;

	const selected: string[][] = [];
	const navigation = useNavigation(
		engine,
		ref(config as VobConfig),
		{ select: (ids) => selected.push(ids) },
	);

	return { navigation, selected };
}

/** A handler that claims everything, so the ORDER is the only thing under test. */
function greedy(pathIds: string[], selectId?: string): VobPathHandler {
	return () => ({ pathIds, selectId });
}

describe('resolvePath', () => {

	it('reads its own name path, with no handlers at all', () => {
		const h = harness();
		expect(h.navigation.resolvePath('/kits/808')).toEqual({ pathIds: ['kits', 'kits/808'] });
		expect(h.navigation.resolvePath('/kits/nope')).toBeNull();
	});

	/*
		The guarantee that makes handlers safe to register: a browser with one behaves exactly
		as it did for every path it could already read. A handler that claims everything is
		registered here precisely so that a wrong order would be visible.
	*/
	it('tries its own parser before any handler', () => {
		const handler = vi.fn(greedy(['elsewhere']));
		const h = harness({ pathHandlers: [handler] });

		expect(h.navigation.resolvePath('/kits/808')).toEqual({ pathIds: ['kits', 'kits/808'] });
		expect(handler).not.toHaveBeenCalled();
	});

	it('asks the handlers for a path it cannot read, in order, first claim winning', () => {
		const declines = vi.fn<VobPathHandler>(() => null);
		const claims = vi.fn(greedy(['C:', 'C:/Users']));
		const after = vi.fn(greedy(['never']));
		const h = harness({ pathHandlers: [declines, claims, after] });

		expect(h.navigation.resolvePath('C:\\Users')).toEqual({ pathIds: ['C:', 'C:/Users'] });
		expect(declines).toHaveBeenCalledWith('C:\\Users');
		expect(after).not.toHaveBeenCalled();
	});

	it('answers null when every handler declines, which is the floor', () => {
		const h = harness({ pathHandlers: [() => null, () => null] });
		expect(h.navigation.resolvePath('C:\\Users')).toBeNull();
	});

	/*
		`allowDuplicateNames` disables OUR parse and not the handlers: a path of names is
		ambiguous when siblings may share one, and an id chain from a handler is not.
	*/
	it('skips its own parser when names may be duplicated, but still asks the handlers', () => {
		const bare = harness({ allowDuplicateNames: true });
		expect(bare.navigation.resolvePath('/kits/808')).toBeNull();

		const handled = harness({
			allowDuplicateNames: true, pathHandlers: [greedy(['kits', 'kits/808'])],
		});
		expect(handled.navigation.resolvePath('/kits/808')).toEqual({
			pathIds: ['kits', 'kits/808'],
		});
	});
});

describe('navigateToPath', () => {

	it('goes where the path resolved, and says it worked', () => {
		const h = harness();
		expect(h.navigation.navigateToPath('/kits/808')).toBe(true);
		expect(h.navigation.currentPathIds.value).toEqual(['kits', 'kits/808']);
	});

	it('leaves the view alone when nothing could read the path', () => {
		const h = harness();
		h.navigation.navigateToPath('/kits');
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

		expect(h.navigation.navigateToPath('C:\\Users')).toBe(false);
		// Still where it was: an unreadable path is not a reason to move anywhere, least of all
		// to the root.
		expect(h.navigation.currentPathIds.value).toEqual(['kits']);
		expect(warn).toHaveBeenCalled();
		warn.mockRestore();
	});

	/*
		A handler that answers a file's folder plus the file: Greg asked a pasted file path to
		land in its folder with the file highlighted. Selection is by ID and applied as given,
		because a lazy source has not read that folder at the moment the jump is made and the
		row does not exist yet.
	*/
	it('selects what the handler named, after arriving', async () => {
		const h = harness({ pathHandlers: [greedy(['C:', 'C:/Users'], 'C:/Users/kick.wav')] });

		expect(h.navigation.navigateToPath('C:\\Users\\kick.wav')).toBe(true);
		expect(h.navigation.currentPathIds.value).toEqual(['C:', 'C:/Users']);

		/*
			Deliberately NOT synchronous, and this is the assertion that says so: the component
			clears the selection when the folder changes, on a watcher, so a selection set in
			the same tick is wiped a moment later. @see navigateToPath.
		*/
		expect(h.selected).toEqual([]);
		await nextTick();
		expect(h.selected).toEqual([['C:/Users/kick.wav']]);
	});

	it('selects nothing when the handler named no leaf', async () => {
		const h = harness({ pathHandlers: [greedy(['C:', 'C:/Users'])] });
		h.navigation.navigateToPath('C:\\Users');
		await nextTick();
		expect(h.selected).toEqual([]);
	});

	/*
		`select` is optional — a navigation built without it simply does not select. Worth a
		test because the alternative is a crash on a browser wired any other way, and `pathIds`
		is the half every caller gets.
	*/
	it('does not need a selection hook to navigate', async () => {
		const engine = {
			registry: ref(new Map<string, VobItem>()),
			registryVersion: ref(0),
			repairPath: (ids: string[]) => ids,
		} as unknown as VobEngine;
		const navigation = useNavigation(
			engine,
			ref({ pathHandlers: [greedy(['C:'], 'C:/x.wav')] } as VobConfig),
		);

		expect(() => navigation.navigateToPath('C:\\x.wav')).not.toThrow();
		expect(navigation.currentPathIds.value).toEqual(['C:']);
		// And the deferred selection must not throw either, which is where a missing hook
		// would actually bite.
		await expect(nextTick()).resolves.toBeUndefined();
	});
});
