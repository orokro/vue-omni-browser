/**
 * @file core/useContextMenu.ts
 * @description Context menu state for VueOmniBrowser.
 *
 * View components call openForItem() on right-click. This composable
 * resolves the correct menu entries from config and dataSpec, applies
 * the current selection, then exposes the open/close state for
 * VobContextMenu.vue to render.
 *
 * Entry resolution order:
 *   1. If the clicked item's type has contextMenu.override = true, use
 *      only its items.
 *   2. Otherwise start with config.contextMenu.menuItems (or built-in defaults)
 *      and append the type-specific items.
 *
 * Built-in default context menu (when nothing is configured):
 *   Open | ─── | Rename | ─── | Copy | Cut | Paste | ─── | Delete
 *
 * Injection key: VOB_CONTEXT_MENU_KEY
 */

import { ref, type Ref } from 'vue';
import type { VobItem, VobConfig, VobDataSpec, VobMenuEntry, VobApi } from '../types';
import type { VobEngine } from './useVobEngine';
import type { VobNavigation } from './useNavigation';
import type { VobSelection } from './useSelection';
import type { VobClipboardState } from './useClipboard';
import type { VobModalState } from './useVobModal';
import type { VobOpenItemState } from './useOpenItem';
import { canCreateFolder, createFolder } from './newFolder';
import { VOB } from '../constants';
import { useT } from '../i18n';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface ResolvedContextEntry {
	kind: 'item' | 'separator';
	/** Unique key for v-for */
	key: string;
	label?: string;
	icon?: string;
	disabled?: boolean;
	/** May be async (e.g. delete requires a confirm dialog). */
	action?: () => void | Promise<void>;
}

export interface VobContextMenuState {
	/** True when the context menu is currently visible. */
	isOpen: Readonly<Ref<boolean>>;
	/** Viewport coordinates of the top-left corner of the menu. */
	position: Readonly<Ref<{ x: number; y: number }>>;
	/** Resolved, ready-to-render menu entries. */
	entries: Readonly<Ref<ResolvedContextEntry[]>>;

	/**
	 * Open the context menu for a right-clicked item.
	 * Resolves entries from config/dataSpec and positions the menu at the cursor.
	 */
	openForItem: (item: VobItem, event: MouseEvent) => void;

	/**
	 * Open the context menu for a right-click on the empty area of a folder view.
	 * Builds a background menu (New Folder / Select All / Paste) respecting
	 * readOnly and clipboard state.
	 *
	 * @param folderId - The parentId of the folder whose background was clicked.
	 * @param event    - The originating MouseEvent.
	 */
	openForBackground: (folderId: string | null, event: MouseEvent) => void;

	/**
	 * Open the context menu with fully custom entries (e.g. right-click on empty space).
	 */
	open: (entries: ResolvedContextEntry[], event: MouseEvent) => void;

	/** Close the context menu. */
	close: () => void;
}

// ----------------------------------------------------------------
// Default menu
// ----------------------------------------------------------------

const DEFAULT_ENTRIES: VobMenuEntry[] = [
	VOB.ACTIONS.OPEN,
	VOB.SEPARATOR,
	VOB.ACTIONS.RENAME,
	VOB.SEPARATOR,
	VOB.ACTIONS.COPY,
	VOB.ACTIONS.CUT,
	VOB.ACTIONS.PASTE,
	VOB.SEPARATOR,
	VOB.ACTIONS.DELETE,
];

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/**
 * Creates and returns the context menu state for a VueOmniBrowser instance.
 *
 * @param getApi - Lazy getter returning the public VobApi (avoids circular init).
 */
export function useContextMenu(
	engine: VobEngine,
	navigation: VobNavigation,
	selection: VobSelection,
	clipboard: VobClipboardState,
	config: Ref<VobConfig>,
	_dataSpec: Ref<VobDataSpec>,
	modal: VobModalState,
	openItem: VobOpenItemState['openItem'],
	getApi: () => VobApi,
): VobContextMenuState {
	/*
		── THE ROWS OF THIS MENU WERE A TABLE OF LITERALS ──────────────────────────────
		`label: 'Rename'` straight into the resolved entry, which renders correctly in every
		language and is English in all of them. Nothing static could see it: it is not in a
		template, so the template ratchet is blind, and the library's own `t` is the identity
		until a host provides one, so `label: t('Rename')` and `label: 'Rename'` look the same
		to a reader and to every test. @see c676, which found six of these by hand.

		`useT` injects, so it has to be called here rather than inside `resolveBuiltinEntry` —
		this composable runs during the browser's `setup` and the resolver runs on a click.
	*/
	const t = useT();
	const isOpen   = ref(false);
	const position = ref<{ x: number; y: number }>({ x: 0, y: 0 });
	const entries  = ref<ResolvedContextEntry[]>([]);

	// ----------------------------------------------------------------
	// Entry resolution
	// ----------------------------------------------------------------

	/**
	 * Resolves a VobMenuEntry into a ResolvedContextEntry.
	 * Returns null for entries that should be skipped (unknown strings, etc.).
	 */
	function resolveEntry(raw: VobMenuEntry, index: number): ResolvedContextEntry | null {
		// Separator
		if (
			raw && typeof raw === 'object' &&
			!Array.isArray(raw) &&
			'type' in raw && (raw as { type: string }).type === 'separator'
		) {
			return { kind: 'separator', key: `sep-${index}` };
		}

		// Built-in action string
		if (typeof raw === 'string') {
			return resolveBuiltinEntry(raw, index);
		}

		// VobItemSpec
		if (raw && typeof raw === 'object' && !Array.isArray(raw) && ('name' in raw || 'onClick' in raw)) {
			const spec = raw as import('../types').VobItemSpec;
			const selectedItems = selection.selectedItems.value;
			const ctx = {
				selectedItems,
				currentFolderId: navigation.currentFolderId.value,
				currentPathIds:  navigation.currentPathIds.value,
				navigateTo: (ids: string[]) => navigation.navigateTo(ids),
				refresh: () => engine.refresh(),
			};
			return {
				kind: 'item',
				key: `spec-${index}`,
				label: spec.name ?? '',
				icon: typeof spec.icon === 'string' ? spec.icon : undefined,
				disabled: spec.disabled ?? false,
				action: spec.onClick ? () => spec.onClick!(ctx) : undefined,
			};
		}

		return null;
	}

	/**
	 * Maps a VOB.ACTIONS.* string to a resolved entry.
	 */
	function resolveBuiltinEntry(actionId: string, index: number): ResolvedContextEntry | null {
		const readOnly     = config.value.readOnly ?? false;
		/*
			Gone rather than greyed, which is what `VobConfig.clipboard` promises. A host that
			turns the clipboard off has a data set where a copy is meaningless rather than
			merely unavailable, and a permanently disabled Copy row only ever teaches the user
			it is dead. @see VobConfig.clipboard.
		*/
		const clipboardOff = (config.value.clipboard ?? true) === false;
		if (clipboardOff && (
			actionId === VOB.ACTIONS.COPY
			|| actionId === VOB.ACTIONS.CUT
			|| actionId === VOB.ACTIONS.PASTE
		)) return null;
		const hasSelection = selection.selectedIds.value.size > 0;
		const singleSel    = selection.selectedIds.value.size === 1;
		const hasClip      = clipboard.hasClipboard.value;

		// The first selected item (used for OPEN type check)
		const firstId   = [...selection.selectedIds.value][0] ?? null;
		const firstItem = firstId ? engine.getItem(firstId) : null;

		switch (actionId) {
			case VOB.ACTIONS.OPEN:
				return {
					kind: 'item', key: `open-${index}`,
					label: t('Open'), icon: 'folder_open',
					disabled: !singleSel,
					action: () => {
						if (!firstItem) return;
						close();
						openItem(firstItem);
					},
				};

			case VOB.ACTIONS.RENAME:
				return {
					kind: 'item', key: `rename-${index}`,
					label: t('Rename'), icon: 'edit',
					disabled: !singleSel || readOnly,
					action: () => {
						document.dispatchEvent(
							new CustomEvent('vob:rename-selected', { detail: { id: firstId } }),
						);
						close();
					},
				};

			case VOB.ACTIONS.COPY:
				return {
					kind: 'item', key: `copy-${index}`,
					label: t('Copy'), icon: 'content_copy',
					disabled: !hasSelection || readOnly,
					action: () => {
						clipboard.copy([...selection.selectedIds.value]);
						close();
					},
				};

			case VOB.ACTIONS.CUT:
				return {
					kind: 'item', key: `cut-${index}`,
					label: t('Cut'), icon: 'content_cut',
					disabled: !hasSelection || readOnly,
					action: () => {
						clipboard.cut([...selection.selectedIds.value]);
						close();
					},
				};

			case VOB.ACTIONS.PASTE:
				return {
					kind: 'item', key: `paste-${index}`,
					label: t('Paste'), icon: 'content_paste',
					disabled: !hasClip || readOnly,
					action: () => {
						clipboard.paste(navigation.currentFolderId.value);
						close();
					},
				};

			case VOB.ACTIONS.DELETE: {
				const count = selection.selectedIds.value.size;
				/*
					── A SENTENCE BUILT FROM A TERNARY AND A TEMPLATE ──────────────────
					`count === 1 ? '1 item' : `${count} items`` and then `Delete ${label}?`
					around it: three fragments in an order the code froze, which is the one
					i18n defect a translator cannot fix downstream. Written as one message
					with its own forms instead, so a language that distinguishes four says
					four things and a language that puts the number last can.

					`n` names the count by the seam's convention — one number is both the
					value and the plural selector, so a caller cannot pass one without the
					other. @see i18n.ts.
				*/
				return {
					kind: 'item', key: `delete-${index}`,
					label: t('Delete'), icon: 'delete',
					disabled: !hasSelection || readOnly,
					action: async () => {
						close();
						const confirmed = await modal.confirm(
							t('Delete {n} item? | Delete {n} items?', { n: count }),
						);
						if (!confirmed) return;
						const ids = [...selection.selectedIds.value];
						const onDelete = config.value.onDelete;
						if (onDelete) {
							const items = ids.map((id) => engine.getItem(id)).filter(Boolean) as VobItem[];
							onDelete(items, getApi());
						} else {
							engine.deleteItems(ids);
						}
						selection.clearSelection();
					},
				};
			}

			case VOB.ACTIONS.NEW_FOLDER:
				return {
					kind: 'item', key: `newfolder-${index}`,
					label: t('New Folder'), icon: 'create_new_folder',
					// Not `readOnly`: a picker is read-only and still makes folders.
					// @see canCreateFolder.
					disabled: !canCreateFolder(config.value),
					action: () => {
						close();
						createFolder(
							engine, navigation.currentFolderId.value, config.value, getApi(), modal, t,
						);
					},
				};

			case VOB.ACTIONS.SELECT_ALL:
				return {
					kind: 'item', key: `selectall-${index}`,
					label: t('Select All'), icon: 'select_all',
					disabled: false,
					action: () => {
						const ids = engine.getChildren(navigation.currentFolderId.value).map((i) => i.id);
						selection.selectAll(ids);
						close();
					},
				};

			default:
				return null;
		}
	}

	/**
	 * Builds the final resolved entry list for the given item.
	 */
	function buildEntries(item: VobItem): ResolvedContextEntry[] {
		const typeDef = engine.getTypeDefinition(item.type);
		const typeCtxMenu = typeDef?.contextMenu;
		const globalCfg = config.value.contextMenu;

		let rawEntries: VobMenuEntry[];

		if (typeCtxMenu?.override) {
			// Type completely overrides the global menu.
			rawEntries = typeCtxMenu.items;
		} else {
			// Start with global (or built-in defaults), append type-specific extras.
			const base = globalCfg?.menuItems ?? DEFAULT_ENTRIES;
			rawEntries = typeCtxMenu?.items ? [...base, VOB.SEPARATOR, ...typeCtxMenu.items] : [...base];
		}

		const resolved: ResolvedContextEntry[] = [];
		for (let i = 0; i < rawEntries.length; i++) {
			const entry = resolveEntry(rawEntries[i], i);
			if (!entry) continue;
			// Collapse duplicate separators.
			if (entry.kind === 'separator' && resolved.at(-1)?.kind === 'separator') continue;
			resolved.push(entry);
		}

		// Remove leading / trailing separators.
		while (resolved.length && resolved[0].kind === 'separator') resolved.shift();
		while (resolved.length && resolved.at(-1)?.kind === 'separator') resolved.pop();

		return resolved;
	}

	// ----------------------------------------------------------------
	// Open / close
	// ----------------------------------------------------------------

	/**
	 * Where the press was. Nothing more.
	 *
	 * ── THIS USED TO GUESS, AND IT ONLY GUESSED AT ONE AXIS ─────────────────────────
	 * It clamped the right edge against a hard-coded 200px width and passed the vertical
	 * coordinate through untouched, with a comment admitting why: the menu does not exist yet,
	 * so there is nothing to measure. That is true and it is not a reason to guess — a menu
	 * opened near the bottom ran off it, and the entries past the edge were unreachable by
	 * scrolling too, since the rule had no `max-height` either.
	 *
	 * The fitting now happens where the menu can actually be read. @see `menuPlacement.ts`,
	 * and `VobContextMenu`, which measures and moves it inside the same frame.
	 */
	function positionMenu(event: MouseEvent): { x: number; y: number } {
		return { x: event.clientX, y: event.clientY };
	}

	function openForItem(item: VobItem, event: MouseEvent): void {
		event.preventDefault();
		// Ensure the right-clicked item is selected.
		if (!selection.isSelected(item.id)) {
			selection.handleClick(item.id, 'none', engine.getChildren(navigation.currentFolderId.value).map((i) => i.id));
		}
		entries.value = buildEntries(item);
		position.value = positionMenu(event);
		isOpen.value = true;
	}

	function open(resolvedEntries: ResolvedContextEntry[], event: MouseEvent): void {
		event.preventDefault();
		entries.value = resolvedEntries;
		position.value = positionMenu(event);
		isOpen.value = true;
	}

	/**
	 * Builds a background context menu for right-clicks on the empty space inside a folder
	 * view: the host's `contextMenu.backgroundMenuItems` when it supplied any, otherwise the
	 * built-in New Folder / Select All / Paste.
	 *
	 * The host's list used to be unreachable here — this function only ever built the trio,
	 * so `menuItems` applied to item clicks alone and a `readOnly` browser's background menu
	 * was three greyed rows nothing could replace. @see VobContextMenuConfig.
	 */
	function openForBackground(folderId: string | null, event: MouseEvent): void {
		const readOnly = config.value.readOnly ?? false;
		const hasClip  = clipboard.hasClipboard.value;
		const targetId = folderId ?? navigation.currentFolderId.value;

		const configured = config.value.contextMenu?.backgroundMenuItems;
		if (configured && configured.length > 0) {
			// Through the same resolver as `menuItems`, so action strings, separators and
			// custom specs all behave the same on a background click as on an item.
			open(
				configured
					.map((raw, index) => resolveEntry(raw, index))
					.filter((entry): entry is ResolvedContextEntry => entry !== null),
				event,
			);
			return;
		}

		const bgEntries: ResolvedContextEntry[] = [
			{
				kind: 'item', key: 'bg-newfolder',
				label: t('New Folder'), icon: 'create_new_folder',
				disabled: !canCreateFolder(config.value),
				action: () => {
					close();
					createFolder(engine, targetId, config.value, getApi(), modal, t);
				},
			},
			{ kind: 'separator', key: 'bg-sep1' },
			{
				kind: 'item', key: 'bg-selectall',
				label: t('Select All'), icon: 'select_all',
				disabled: false,
				action: () => {
					const ids = engine.getChildren(targetId).map((i) => i.id);
					selection.selectAll(ids);
					close();
				},
			},
			{
				kind: 'item', key: 'bg-paste',
				label: t('Paste'), icon: 'content_paste',
				disabled: !hasClip || readOnly,
				action: () => {
					clipboard.paste(targetId);
					close();
				},
			},
		];

		open(bgEntries, event);
	}

	function close(): void {
		isOpen.value = false;
	}

	return { isOpen, position, entries, openForItem, openForBackground, open, close };
}
