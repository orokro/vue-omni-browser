import { describe, expect, it } from 'vitest';
import { effectScope, isReactive, nextTick, reactive, shallowRef } from 'vue';
import { useVobEngine } from '../src/core/useVobEngine';
import { pathIdsToString } from '../src/utils/pathUtils';
import type { VobConfig, VobFlatItemInput } from '../src/types';

/**
 * How the engine takes in `:data`, and what it calls an id it does not hold.
 *
 * ── THE PROFILE THIS FILE EXISTS BECAUSE OF ─────────────────────────────────────────
 * Noodle's file picker, opened over a sample library, spent half of a 680 ms task in Vue's
 * deep `traverse` of this engine's `:data` watcher — and the root component had wrapped the
 * host's plain array in a deep `ref`, so the walk was minting a proxy for every row on the way.
 * Mounting over 102,000 rows took 1.25 s; without the walk, 0.1 s.
 *
 * The watcher now watches the array's identity always, and its contents only when the host
 * handed in something reactive — the one case where an edit in place could ever be seen. Both
 * halves are pinned here, because the cheap half is the one that silently drops a behaviour.
 */

const row = (id: string, parentId: string | null, name = id): VobFlatItemInput =>
	({ id, parentId, name, type: 'file' }) as VobFlatItemInput;

function rig(data: VobFlatItemInput[], config: Partial<VobConfig> = {}) {
	const source = shallowRef(data);
	const scope = effectScope();
	const engine = scope.run(() => useVobEngine(
		shallowRef({ dataMode: 'flat', ...config } as VobConfig),
		shallowRef({ types: [] }),
		source,
	))!;
	return { engine, source, scope };
}

describe('the :data watcher', () => {
	it('does not make a plain array reactive, or anything in it', () => {
		const rows = [row('kits', null), row('kits/a', 'kits')];
		const { engine } = rig(rows);
		expect(isReactive(rows)).toBe(false);
		expect(isReactive(engine.getItem('kits/a'))).toBe(false);
		// The registry holds the host's own objects, not copies or proxies of them.
		expect(engine.getItem('kits/a')).toBe(rows[1]);
	});

	it('re-ingests when the host hands in a new array', async () => {
		const { engine, source } = rig([row('a', null)]);
		source.value = [row('a', null), row('b', null)];
		await nextTick();
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['a', 'b']);
	});

	it('still sees an edit in place, when the array it was handed is reactive', async () => {
		const rows = reactive([row('a', null)]);
		const { engine } = rig(rows as VobFlatItemInput[]);
		rows.push(row('b', null));
		await nextTick();
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['a', 'b']);
		rows[0]!.name = 'renamed';
		await nextTick();
		expect(engine.getItem('a')?.name).toBe('renamed');
	});

	it('stops watching the old reactive array once a new one arrives', async () => {
		const old = reactive([row('a', null)]);
		const { engine, source } = rig(old as VobFlatItemInput[]);
		source.value = [row('z', null)];
		await nextTick();
		old.push(row('b', null));
		await nextTick();
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['z']);
	});

	it('and stops altogether when its scope does, including a watcher armed after setup', async () => {
		/*
			Arrives AFTER setup, which is the case that matters: a watcher made in setup's own
			immediate callback belongs to the scope anyway, and one made in a later callback
			belongs to nothing — so only `onScopeDispose` stops it.
		*/
		const { engine, source, scope } = rig([row('z', null)]);
		const rows = reactive([row('a', null)]);
		source.value = rows as VobFlatItemInput[];
		await nextTick();
		scope.stop();
		rows.push(row('b', null));
		await nextTick();
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['a']);
	});
});

describe('children, from an index built once per registry', () => {
	it('answers per folder, in the order the rows arrived', () => {
		const { engine } = rig([
			row('kits', null), row('loops', null),
			row('kits/b', 'kits'), row('loops/x', 'loops'), row('kits/a', 'kits'),
		]);
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['kits', 'loops']);
		expect(engine.getChildren('kits').map((i) => i.id)).toEqual(['kits/b', 'kits/a']);
		expect(engine.getChildren('nowhere')).toEqual([]);
	});

	it('follows a mutation, which always swaps the registry', () => {
		const { engine } = rig([row('kits', null), row('kits/a', 'kits')]);
		engine.moveItems(['kits/a'], null);
		expect(engine.getChildren('kits')).toEqual([]);
		expect(engine.getChildren(null).map((i) => i.id)).toEqual(['kits', 'kits/a']);
	});
});

describe('what an id with no item is called', () => {
	it('is the item’s name whenever there is an item', () => {
		const { engine } = rig([row('system://C%3A', null, 'C:')], { labelOfId: () => 'WRONG' });
		expect(engine.nameOf('system://C%3A')).toBe('C:');
	});

	it('is the consumer’s label for an id not listed yet', () => {
		const { engine } = rig([], {
			labelOfId: (id) => decodeURIComponent(id.split('/').filter(Boolean).at(-1) ?? id),
		});
		expect(engine.nameOf('system://C%3A/My%20Samples')).toBe('My Samples');
	});

	it('is the id itself without one, as it always was', () => {
		const { engine } = rig([]);
		expect(engine.nameOf('system://C%3A/x')).toBe('system://C%3A/x');
	});

	it('is what the path string is made of', () => {
		const { engine } = rig([row('a', null, 'Alpha')], { labelOfId: (id) => `<${id}>` });
		expect(pathIdsToString(['a', 'b'], engine.registry.value, engine.nameOf)).toBe('/Alpha/<b>');
		// And the default, for every other caller, is unchanged.
		expect(pathIdsToString(['a', 'b'], engine.registry.value)).toBe('/Alpha/b');
	});
});
