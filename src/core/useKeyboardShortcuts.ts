/**
 * @file core/useKeyboardShortcuts.ts
 * @description Keyboard shortcut handling for VueOmniBrowser.
 *
 * Attaches a single keydown listener to `document`. Only processes events
 * when focus is within the browser's container element (or on document.body
 * with no other focused element), so it doesn't steal keystrokes from the
 * surrounding page.
 *
 * Built-in shortcuts:
 *   Delete / Backspace  → delete selected items
 *   F2                  → start inline rename on single selected item
 *   Ctrl/Cmd + C        → copy selection
 *   Ctrl/Cmd + X        → cut selection
 *   Ctrl/Cmd + V        → paste into current folder
 *   Ctrl/Cmd + A        → select all visible items in current folder
 *   Escape              → cancel rename OR clear selection
 *   Enter               → navigate into selected folder
 *   Arrow Up / Down     → move the selection one item, Shift to extend
 *   Page Up / Down      → move it a screenful, measured from the view
 *   Home / End          → first and last item
 *   any printable key   → jump to the next name starting with what you type
 *
 * The six movement keys also SCROLL, which nothing in this package used to do — there was not
 * a `scrollTop` anywhere in it, so Arrow Down in a long folder moved the selection off the
 * bottom edge and left the view where it was. @see useViewport, which is where a screenful and
 * a scroll-into-view both come from.
 *
 * User-defined shortcuts are read from config.keyboardShortcuts.
 * Each entry specifies keys[], an optional VOB.ACTIONS.* string, and an
 * optional onPress callback. Built-ins take precedence.
 */

import { onUnmounted, watchEffect, type Ref } from 'vue';
import type { VobApi, VobConfig, VobItem } from '../types';
import type { VobEngine } from './useVobEngine';
import type { VobNavigation } from './useNavigation';
import type { VobSelection } from './useSelection';
import type { VobVisibleItems } from './useVisibleItems';
import type { VobClipboardState } from './useClipboard';
import type { VobInlineRenameState } from './useInlineRename';
import type { VobModalState } from './useVobModal';
import type { VobOpenItemState } from './useOpenItem';
import type { VobViewport } from './useViewport';
import {
	TYPE_AHEAD_IDLE, type TypeAheadState,
	isTypeAheadKey, typeAheadPush, typeAheadTarget,
} from './typeAhead';
import { canCreateFolder, createFolder } from './newFolder';
import { VOB } from '../constants';
import { useT } from '../i18n';

/**
 * The keys that move the selection through the list.
 *
 * A Set rather than a chain of comparisons, because the switch below needs the same six names
 * and two spellings of one list is how a key gets handled in one place and not the other.
 */
const MOVE_KEYS: ReadonlySet<string> = new Set([
	'ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End',
]);

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/**
 * Registers keyboard shortcuts for a VueOmniBrowser instance.
 * This composable has no return value — it registers side effects only.
 *
 * @param containerRef - Ref pointing at the root .vob-container element.
 * @param engine       - VobEngine instance.
 * @param navigation   - VobNavigation instance.
 * @param selection    - VobSelection instance.
 * @param sortFilter   - VobSortFilter instance (for visible-item ordering).
 * @param clipboard    - VobClipboardState instance.
 * @param inlineRename - VobInlineRenameState instance.
 * @param config       - Reactive config ref.
 * @param dataSpec     - Reactive dataSpec ref.
 */
export function useKeyboardShortcuts(
	containerRef: Ref<HTMLElement | null>,
	/** What is on screen. @see useVisibleItems, and `visibleItems` below. */
	visible: VobVisibleItems,
	engine: VobEngine,
	navigation: VobNavigation,
	selection: VobSelection,
	clipboard: VobClipboardState,
	inlineRename: VobInlineRenameState,
	config: Ref<VobConfig>,
	modal: VobModalState,
	openItem: VobOpenItemState['openItem'],
	getApi: () => VobApi,
	viewport: VobViewport,
	/**
	 * The clock, injectable so the type-ahead's reset window can be tested without waiting.
	 *
	 * A default parameter and not a module-level import, for the reason `PickerStorage` gives
	 * one layer up: a seam that already exists costs nothing, and a function reaching for a
	 * global is a function that has to be rewritten to be observed.
	 */
	now: () => number = () => Date.now(),
): void {
	// `inject`, so it must be read here rather than inside the handler. @see i18n.ts.
	const t = useT();

	/** The type-ahead buffer. Plain, not reactive: nothing draws it. @see typeAhead.ts. */
	let typeAhead: TypeAheadState = TYPE_AHEAD_IDLE;

	/**
	 * Confirm, then delete — through `config.onDelete` when the host provided one.
	 *
	 * One function because there are two ways to press Delete, the built-in key and a
	 * user-defined shortcut bound to `VOB.ACTIONS.DELETE`, and both used to call
	 * `engine.deleteItems` directly. In controlled mode that deleted the row out of VOB's own
	 * registry and never told the host, so the item vanished and came back the next time
	 * `:data` was re-ingested: a delete that appears to work and does not. The context menu's
	 * Delete always asked the hook; these two did not, and a rule with an exception nobody
	 * wrote down is a rule that is wrong somewhere.
	 */
	function deleteSelected(): void {
		const count = selection.selectedIds.value.size;
		const ids = [...selection.selectedIds.value];
		/*
			The THIRD copy of this sentence: `VobButton`, `useContextMenu` and here, written in
			three batches and identical in all three. One message now, so a host translates it
			once and the three ways of pressing Delete cannot come to ask different questions.
		*/
		void modal.confirm(
			t('Delete {n} item? | Delete {n} items?', { n: count }),
		).then((confirmed) => {
			if (!confirmed) return;
			const onDelete = config.value.onDelete;
			if (onDelete) {
				const items = ids
					.map((id) => engine.getItem(id))
					.filter((item): item is VobItem => item !== undefined && item !== null);
				onDelete(items, getApi());
			} else {
				engine.deleteItems(ids);
			}
			selection.clearSelection();
		});
	}
	// ----------------------------------------------------------------
	// Helpers
	// ----------------------------------------------------------------

	/** Returns true only when focus is inside our container (or on body). */
	function isFocusedInContainer(): boolean {
		const container = containerRef.value;
		if (!container) return false;
		const active = document.activeElement;
		if (!active || active === document.body) return true;
		return container.contains(active);
	}

	/**
	 * Whether the keystroke belongs to a field somebody is typing in.
	 *
	 * ── A BUG THAT TYPE-AHEAD MADE UNAVOIDABLE RATHER THAN ONE IT CAUSED ────────────
	 * The nav bar's search box and its path entry are inside this container, so
	 * `isFocusedInContainer` has always said yes to them. Ctrl+A in the search box has
	 * therefore always selected every file instead of the text, and Delete with a selection
	 * has always offered to delete the files. Nobody reported it; type-ahead would have made
	 * it loud, because every letter typed into the search box would have jumped the list and
	 * then been swallowed before the box could receive it.
	 *
	 * The built-in rename input needs no help from this — each view's own handler stops
	 * propagation on Enter and Escape, so those never reach this listener at all — and
	 * `isRenaming` stays for a host that renders its own editor.
	 */
	function isTyping(): boolean {
		const el = document.activeElement as HTMLElement | null;
		if (!el) return false;
		const tag = el.tagName;
		return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
	}

	/**
	 * The visible items — literally the list the view is drawing, not a copy of how it got it.
	 *
	 * ── IT USED TO COMPOSE THE PIPELINE ITSELF, AND THAT WAS TWO BUGS ───────────────
	 * This was `applyToItems(searchingBelow ? getDescendants : getChildren)`, the same
	 * expression the three views each wrote. The correctness half is that a keyboard walking
	 * a different list from the drawn one moves the selection to a row nobody can see — and
	 * the capped deep list would have made that certain rather than theoretical, since the
	 * views draw 300 rows and this would have walked eleven thousand.
	 *
	 * The other half is that it is a FUNCTION, called on every keypress, with no cache at
	 * all — and on a library-sized registry that pipeline is seconds. @see useVisibleItems,
	 * which is one `computed` for the whole browser.
	 */
	function visibleItems(): readonly VobItem[] {
		return visible.items.value;
	}

	/**
	 * Where the keyboard's cursor is in the visible list, or -1 for nowhere.
	 *
	 * The pivot is the last selected item when moving forward and the first when moving back,
	 * which is what makes Shift+Arrow grow a range from the end you are travelling towards
	 * rather than from wherever the Set happened to start.
	 */
	function cursorIndex(ids: string[], forward: boolean): number {
		const selIds = [...selection.selectedIds.value];
		if (selIds.length === 0) return -1;
		const pivot = forward ? selIds[selIds.length - 1] : selIds[0];
		return ids.indexOf(pivot!);
	}

	/**
	 * Select the item at `index`, extending from the anchor when asked, and bring it into view.
	 *
	 * Clamped rather than wrapped: Page Down near the bottom lands ON the bottom, which is
	 * what every list does and what makes End redundant-but-reassuring rather than the only
	 * way to reach the last item. @see typeAheadMatch, which wraps — because a cycle is the
	 * one gesture here that means to come round again.
	 */
	function moveTo(ids: string[], index: number, extend: boolean): void {
		const id = ids[Math.max(0, Math.min(ids.length - 1, index))];
		if (id === undefined) return;
		selection.handleClick(id, extend ? 'shift' : 'none', ids);
		viewport.reveal(id);
	}

	/** Builds a VobActionContext object for custom shortcut callbacks. */
	function makeActionContext() {
		return {
			selectedItems: selection.selectedItems.value,
			currentFolderId: navigation.currentFolderId.value,
			currentPathIds: navigation.currentPathIds.value,
			navigateTo: (ids: string[]) => navigation.navigateTo(ids),
			refresh: () => engine.refresh(),
		};
	}

	// ----------------------------------------------------------------
	// Built-in handler
	// ----------------------------------------------------------------

	/**
	 * Attempt to handle a keydown event as a built-in shortcut.
	 * Returns true if the event was consumed (i.e. we handled the key, even
	 * if the async delete is still pending confirmation).
	 */
	function handleBuiltin(event: KeyboardEvent): boolean {
		const cfg      = config.value;
		const readOnly = cfg.readOnly ?? false;
		// @see VobConfig.clipboard — a store where a copy has no meaning turns these off.
		const clipboardEnabled = cfg.clipboard ?? true;
		const hasSel   = selection.selectedIds.value.size > 0;
		const singleSel = selection.selectedIds.value.size === 1;
		const isRenaming = inlineRename.renamingId.value !== null;
		const ctrl = event.ctrlKey || event.metaKey;

		/*
			── ANYTHING THAT IS NOT MORE TYPING ENDS THE SEARCH ────────────────────────
			Found by the probe, and it is the difference between a feature and a trap: the
			buffer survived every other key, so pressing Home between two searches left the
			first one's letters in front of the second. `o`, Home, `s`, `n` searched for `osn`
			and found nothing — which looks exactly like type-ahead not working, because from
			the user's side it is.

			Every file manager does this and none of them mention it. An arrow, Home, Enter,
			Escape, a Ctrl chord: all of them mean the user has moved on, and the next letter
			starts a new word. Only an unmodified printable key continues one.
		*/
		if (ctrl || event.altKey || !isTypeAheadKey(event.key, typeAhead.text !== '')) {
			typeAhead = TYPE_AHEAD_IDLE;
		}

		// Escape: cancel rename first, then clear selection.
		if (event.key === 'Escape') {
			if (isRenaming) {
				event.preventDefault();
				inlineRename.cancelRename();
				return true;
			}
			if (hasSel) {
				event.preventDefault();
				selection.clearSelection();
				return true;
			}
		}

		// Don't handle anything else while renaming — the rename input owns the keyboard.
		if (isRenaming) return false;

		// Delete / Backspace → confirm then delete selected
		if ((event.key === 'Delete' || event.key === 'Backspace') && !ctrl) {
			if (hasSel && !readOnly) {
				event.preventDefault();
				deleteSelected();
				return true;
			}
		}

		// F2 → inline rename
		if (event.key === 'F2') {
			if (singleSel && !readOnly) {
				event.preventDefault();
				const id = [...selection.selectedIds.value][0];
				inlineRename.startRename(id);
				return true;
			}
		}

		// Ctrl+C → copy
		if (ctrl && event.key === 'c') {
			if (hasSel && !readOnly && clipboardEnabled) {
				event.preventDefault();
				clipboard.copy([...selection.selectedIds.value]);
				return true;
			}
		}

		// Ctrl+X → cut
		if (ctrl && event.key === 'x') {
			if (hasSel && !readOnly && clipboardEnabled) {
				event.preventDefault();
				clipboard.cut([...selection.selectedIds.value]);
				return true;
			}
		}

		// Ctrl+V → paste
		if (ctrl && event.key === 'v') {
			if (clipboard.hasClipboard.value && !readOnly && clipboardEnabled) {
				event.preventDefault();
				clipboard.paste(navigation.currentFolderId.value);
				return true;
			}
		}

		// Ctrl+A → select all
		if (ctrl && event.key === 'a') {
			event.preventDefault();
			selection.selectAll(visibleItems().map((i) => i.id));
			return true;
		}

		// Enter → open selected item (navigate for containers, fire onOpen for all).
		if (event.key === 'Enter' && singleSel) {
			const id   = [...selection.selectedIds.value][0];
			const item = engine.getItem(id);
			if (item) {
				event.preventDefault();
				openItem(item);
				return true;
			}
		}

		// Arrow / Page / Home / End — move or extend the selection through the visible list.
		if (MOVE_KEYS.has(event.key)) {
			const items = visibleItems();
			if (items.length === 0) return false;

			event.preventDefault();

			const ids  = items.map((i) => i.id);
			const last = ids.length - 1;
			const forward = event.key === 'ArrowDown' || event.key === 'PageDown'
				|| event.key === 'End';

			/*
				── NO SELECTION IS A POSITION, NOT A SPECIAL CASE ──────────────────────
				Treating "nothing selected" as just before the start when moving forward, and
				just past the end when moving back, makes all four keys fall out of the same
				arithmetic: Arrow Down lands on 0, Arrow Up on the last item, Page Down a page
				in from the top, Page Up a page in from the bottom. The version this replaces
				had the two arrow answers written out by hand, which is fine for two keys and
				would have been four more branches for these.
			*/
			const found = cursorIndex(ids, forward);
			const at = found === -1 ? (forward ? -1 : ids.length) : found;

			let next: number;
			switch (event.key) {
				case 'Home':     next = 0; break;
				case 'End':      next = last; break;
				case 'PageUp':   next = at - viewport.pageSize(ids); break;
				case 'PageDown': next = at + viewport.pageSize(ids); break;
				case 'ArrowUp':  next = at - 1; break;
				default:         next = at + 1; break;
			}

			moveTo(ids, next, event.shiftKey);
			return true;
		}

		/*
			── TYPE-AHEAD, LAST, BECAUSE IT CLAIMS EVERY PRINTABLE KEY ─────────────────
			Anything above that wants a letter — the clipboard three, Select All — is a Ctrl
			chord and has already returned by here. What is left is a bare character, and in a
			focused file list a bare character means "find this". @see typeAhead.ts for the
			rule; this is the part of it that needs the list and the clock.

			Not consumed when nothing matches: a key that found no file should leave the event
			alone rather than silently swallow it, so a host listening further out still hears
			the letter nobody's filename began with.

			── AND EVERY MODIFIED KEY IS SOMEBODY ELSE'S ───────────────────────────────
			`ctrl` and `alt` are checked here and not only above, because the four chords this
			file claims are not the only ones in the room: a host's own Ctrl+Z would otherwise
			fall through to here and jump to the first file beginning with Z. The first version
			of this guard excluded `alt` alone and the test that was supposed to catch it was
			passing on Select All's branch instead — @see listKeys.test.ts, where the reading
			now uses a chord nothing here claims.
		*/
		if (isTypeAheadKey(event.key, typeAhead.text !== '') && !ctrl && !event.altKey) {
			const items = visibleItems();
			if (items.length === 0) return false;

			typeAhead = typeAheadPush(typeAhead, event.key, now(), config.value.typeAheadMs);
			const ids = items.map((i) => i.id);
			const target = typeAheadTarget(
				items.map((i) => i.name),
				cursorIndex(ids, true),
				typeAhead,
			);
			if (target === -1) return false;

			event.preventDefault();
			// Never extended with Shift: a capital S is how you type a capital S, and a list
			// that selected a range because you reached for one would be unusable.
			moveTo(ids, target, false);
			return true;
		}

		return false;
	}

	// ----------------------------------------------------------------
	// User-defined shortcut handler
	// ----------------------------------------------------------------

	/**
	 * Attempt to match and run a user-defined shortcut.
	 * Returns true if the event was consumed.
	 */
	function handleUserDefined(event: KeyboardEvent): boolean {
		const shortcuts = config.value.keyboardShortcuts;
		if (!shortcuts?.length) return false;

		for (const shortcut of shortcuts) {
			if (!shortcut.keys.includes(event.key)) continue;

			event.preventDefault();

			if (shortcut.action) {
				// Map action string to a built-in operation.
				const readOnly = config.value.readOnly ?? false;
				const hasSel   = selection.selectedIds.value.size > 0;

				switch (shortcut.action) {
					case VOB.ACTIONS.DELETE:
						if (hasSel && !readOnly) deleteSelected();
						break;
					case VOB.ACTIONS.RENAME:
						if (selection.selectedIds.value.size === 1 && !readOnly) {
							inlineRename.startRename([...selection.selectedIds.value][0]);
						}
						break;
					case VOB.ACTIONS.COPY:
						if (hasSel && !readOnly) clipboard.copy([...selection.selectedIds.value]);
						break;
					case VOB.ACTIONS.CUT:
						if (hasSel && !readOnly) clipboard.cut([...selection.selectedIds.value]);
						break;
					case VOB.ACTIONS.PASTE:
						if (clipboard.hasClipboard.value && !readOnly) {
							clipboard.paste(navigation.currentFolderId.value);
						}
						break;
					case VOB.ACTIONS.SELECT_ALL:
						selection.selectAll(visibleItems().map((i) => i.id));
						break;
					case VOB.ACTIONS.NEW_FOLDER:
						/*
							Through `createFolder`, which is the one place that knows to ask
							`onCreate` when the host provided one. Three of the four callers of
							this gesture had been fixed for that separately and the fourth — the
							buttons bar — never was. @see newFolder.ts.
						*/
						if (canCreateFolder(config.value)) {
							createFolder(
								engine, navigation.currentFolderId.value, config.value, getApi(),
								modal, t,
							);
						}
						break;
				}
			} else if (shortcut.onPress) {
				shortcut.onPress(makeActionContext());
			}

			return true;
		}

		return false;
	}

	// ----------------------------------------------------------------
	// Listener
	// ----------------------------------------------------------------

	function onKeydown(event: KeyboardEvent): void {
		if (!isFocusedInContainer()) return;
		/*
			A field with focus owns its own keystrokes — the nav bar's search box and path
			entry, and anything a host has put inside the browser. Escape still comes through,
			because it is the one key that means "whatever is going on, stop", and the built-in
			handler's first branch is a rename that needs cancelling. @see isTyping.
		*/
		/*
			── IS THIS BROWSER THE ONE THE USER IS IN? ─────────────────────────────────
			Asked first, before anything else looks at the key. The listener is on `document`,
			so every browser on the page hears every key, and only the host knows which window
			the user is actually working in. @see VobConfig.keyboardActive, which has the
			measurement — ArrowDown moving a file browser's selection while the track editor
			held the keyboard.

			Absent means yes, so a host with no focus system of its own behaves as before.
		*/
		if (config.value.keyboardActive?.() === false) return;
		if (isTyping() && event.key !== 'Escape') return;
		// User-defined shortcuts run first so they can override built-ins.
		if (handleUserDefined(event)) return;
		handleBuiltin(event);
	}

	/*
		Attached only while `config.keyboard` allows it, and genuinely detached when it does
		not — rather than a listener that bails on every key. A host turning this off has its
		own keyboard system and the point is that this one is NOT in the room: a listener that
		exists and declines is still a listener somebody has to reason about when the two
		disagree. @see VobConfig.keyboard.

		Watched rather than read once, because config is a reactive prop and a host may flip it
		— the picker dialog hands the keyboard over while it is modal, for instance.
	*/
	let bound = false;
	watchEffect(() => {
		const wanted = config.value.keyboard ?? true;
		if (wanted === bound) return;
		if (wanted) document.addEventListener('keydown', onKeydown);
		else document.removeEventListener('keydown', onKeydown);
		bound = wanted;
	});

	onUnmounted(() => {
		if (bound) document.removeEventListener('keydown', onKeydown);
		bound = false;
	});
}
