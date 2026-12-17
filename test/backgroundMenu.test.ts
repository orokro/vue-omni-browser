import { computed, ref } from 'vue';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { useContextMenu } from '../src/core/useContextMenu';
import type { VobConfig, VobDataSpec, VobItem } from '../src/types';

/**
 * What a right-click on empty space offers.
 *
 * ── THE BUG THIS IS HERE FOR ────────────────────────────────────────────────────────
 * `contextMenu.menuItems` was reached only by a right-click on an ITEM. The background menu
 * was built from a hard-coded list — New Folder / Select All / Paste — so a host that
 * configured a menu got its own entries on an item and the library's on empty space, with no
 * warning and nothing in the types to say so.
 *
 * Under `readOnly` that produced a menu of greyed rows a host could not replace, which is
 * what Greg reported: *"I noticed that new folder is grayed out in the context menu."* The
 * host had already said which of its mutations exist; the browser was not listening.
 *
 * So the three things asserted here are: the host's list is used, the built-ins still appear
 * when there is no list, and `readOnly` does not reach into the host's entries — because
 * `readOnly` means "the browser must not mutate", not "the host cannot".
 */

/** `positionMenu` reads `window.innerWidth`, and the suite runs on node. */
beforeAll(() => {
	(globalThis as unknown as { window: { innerWidth: number } }).window = { innerWidth: 1000 };
});

/** Enough of a right-click for `open` to work with. */
function rightClick(): MouseEvent {
	return { clientX: 40, clientY: 60, preventDefault: () => {} } as unknown as MouseEvent;
}

/**
 * The composable's nine collaborators, as the few members the background path touches.
 *
 * Deliberately not a kinder stand-in than the real thing: anything this menu reaches for and
 * these do not have is a `TypeError` in the test rather than a silent pass.
 */
function menuFor(config: VobConfig) {
	const selectedIds = ref(new Set<string>());
	const engine = {
		registry: ref(new Map<string, VobItem>()),
		getItem: () => null,
		getChildren: () => [] as VobItem[],
		getTypeDefinition: () => ({ slug: 'file' }),
		uniqueChildName: (base: string) => base,
		createItem: () => 'made',
		refresh: () => {},
	};
	const navigation = {
		currentFolderId: computed(() => null),
		currentPathIds: computed(() => [] as string[]),
		navigateTo: () => {},
	};
	const selection = {
		selectedIds,
		selectedItems: computed(() => [] as VobItem[]),
		selectAll: () => {},
		isSelected: () => false,
		handleClick: () => {},
		clearSelection: () => {},
	};
	const clipboard = { hasClipboard: computed(() => false), paste: () => {}, copy: () => {}, cut: () => {} };

	return useContextMenu(
		engine as never,
		navigation as never,
		selection as never,
		clipboard as never,
		ref(config),
		ref({ types: [] } as VobDataSpec),
		{} as never,
		() => {},
		(() => ({})) as never,
	);
}

describe('background context menu', () => {

	it('uses the host\'s entries when it supplied any', () => {
		const onClick = vi.fn();
		const menu = menuFor({
			contextMenu: {
				enabled: true,
				backgroundMenuItems: [
					{ name: 'New folder', icon: 'create_new_folder', onClick },
					{ name: 'Add files…', icon: 'note_add', onClick: () => {} },
				],
			},
		});

		menu.openForBackground(null, rightClick());

		expect(menu.entries.value.map((e) => e.label)).toEqual(['New folder', 'Add files…']);
		menu.entries.value[0]!.action!();
		expect(onClick).toHaveBeenCalledOnce();
	});

	it('still builds the library\'s own menu when the host supplied none', () => {
		const menu = menuFor({});
		menu.openForBackground(null, rightClick());
		expect(menu.entries.value.filter((e) => e.kind === 'item').map((e) => e.label))
			.toEqual(['New Folder', 'Select All', 'Paste']);
	});

	it('does not grey the host\'s entries under readOnly', () => {
		/*
			The whole point. `readOnly` stops the BROWSER mutating its own registry — it says
			nothing about what the host can do, and a host only lists an entry it has
			implemented. Greying these would make the flag mean "this browser is a picture".
		*/
		const menu = menuFor({
			readOnly: true,
			contextMenu: { backgroundMenuItems: [{ name: 'New folder', onClick: () => {} }] },
		});
		menu.openForBackground(null, rightClick());
		expect(menu.entries.value.map((e) => e.disabled)).toEqual([false]);

		// And the built-in it replaces IS greyed, which is what made the host's list necessary.
		const builtin = menuFor({ readOnly: true });
		builtin.openForBackground(null, rightClick());
		expect(builtin.entries.value.find((e) => e.label === 'New Folder')?.disabled).toBe(true);
	});

	it('falls back to the built-ins for an empty list rather than an empty menu', () => {
		// An empty array is almost always a host computing its entries and getting none yet.
		// A menu with no rows at all looks like the right-click did not register.
		const menu = menuFor({ contextMenu: { backgroundMenuItems: [] } });
		menu.openForBackground(null, rightClick());
		expect(menu.entries.value.length).toBeGreaterThan(0);
	});
});
