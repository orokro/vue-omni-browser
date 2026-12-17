/**
 * @file core/useInlineRename.ts
 * @description Inline rename state for VueOmniBrowser.
 *
 * Manages which item (if any) is currently being renamed and the live
 * value of the rename input field. All view components inject this to
 * render a text input in place of the item name when `renamingId` matches.
 *
 * Listens on `document` for the `vob:rename-selected` custom DOM event
 * dispatched by VobButton.vue when the built-in RENAME button is clicked.
 *
 * Injection key: VOB_INLINE_RENAME_KEY
 */

import { ref, onUnmounted, watch, type Ref } from 'vue';
import type { VobEngine } from './useVobEngine';
import type { VobApi, VobConfig } from '../types';
import { withExtension } from './fileName';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface VobInlineRenameState {
	/** The ID of the item currently being renamed, or null if none. */
	renamingId: Readonly<Ref<string | null>>;
	/** The live value of the rename input. Bind to the input's v-model. */
	renameValue: Ref<string>;

	/**
	 * Begin renaming the given item. No-ops if config.readOnly is true.
	 * @param id - The item to rename.
	 */
	startRename: (id: string) => void;

	/**
	 * Commit the pending rename. Applies the trimmed renameValue to the item
	 * via engine.updateItem, then clears the renaming state.
	 * No-ops silently if renameValue is empty after trimming.
	 */
	commitRename: () => void;

	/**
	 * Abort the current rename without saving any changes.
	 */
	cancelRename: () => void;

	/**
	 * Returns true if the given item ID is currently being renamed.
	 * Convenience helper for view template conditionals.
	 */
	isRenaming: (id: string) => boolean;
}

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/**
 * Creates and returns inline-rename state for a VueOmniBrowser instance.
 *
 * @param engine - The VobEngine instance (item lookup + updateItem).
 * @param config - The reactive config ref (checked for readOnly + onRename hook).
 * @param getApi - Lazy getter returning the public VobApi (avoids circular init).
 * @param say - How to tell the user a name was refused. Lazy for the same reason as
 *              `getApi`: the modal is built after this is.
 */
export function useInlineRename(
	engine: VobEngine,
	config: Ref<VobConfig>,
	getApi: () => VobApi,
	say: (message: string) => void = () => {},
): VobInlineRenameState {
	const renamingId = ref<string | null>(null);
	const renameValue = ref('');

	/*
		── CHARACTERS A NAME MAY NEVER HOLD, TAKEN OUT AS THEY ARRIVE ──────────────────
		A watch rather than an input handler, so typing and pasting are the same code and
		none of the four views has to know about it — they all bind this one ref.

		Silent on purpose. A dialog per keystroke is worse than the typo it prevents, and the
		character never appearing is its own explanation. The rules that CANNOT be checked
		this way — a trailing space, a reserved name, emptiness — are `validateName`'s, at
		commit, where a whole name exists to judge. @see VobConfig.illegalNameChars.
	*/
	watch(renameValue, (value) => {
		const illegal = config.value.illegalNameChars;
		if (!illegal) return;

		// `replace` with a non-global pattern takes only the first, which would leave the
		// second backslash of a paste sitting in the field.
		const every = illegal.global ? illegal : new RegExp(illegal.source, `${illegal.flags}g`);

		const clean = value.replace(every, '');
		if (clean !== value) renameValue.value = clean;
	});

	// ----------------------------------------------------------------
	// Actions
	// ----------------------------------------------------------------

	/**
	 * Start renaming an item. Prefills the input with the current name.
	 */
	function startRename(id: string): void {
		if (config.value.readOnly) return;
		const item = engine.getItem(id);
		if (!item) return;

		renamingId.value = id;
		renameValue.value = item.name as string;
	}

	/**
	 * Save the rename. If config.onRename is provided, delegates to the hook
	 * (controlled mode — caller owns state). Otherwise mutates via engine directly.
	 * Clears the renaming state afterwards regardless.
	 */
	function commitRename(): void {
		if (!renamingId.value) return;

		const item = engine.getItem(renamingId.value);
		/*
			── THE EXTENSION GOES BACK ON WHEN THE USER DROPS IT ────────────────────
			Greg: *"I renamed a palette and it dropped the ndlpal and icon rendering until I
			put it back."* The extension decides a file's type, its icon, and whether anything
			can read it at all — and it is the easiest thing in the world to leave off, now
			that the rename box opens with only the stem selected.

			Folders are left alone: a folder has no extension, and `New.Folder` would otherwise
			be treated as one.

			A user who typed their OWN extension keeps it, matching or not. @see withExtension.
		*/
		const typed = renameValue.value.trim();
		const trimmed = item && item.type !== 'folder'
			? withExtension(typed, String(item.name))
			: typed;

		/*
			── A REFUSAL REVERTS, RATHER THAN HOLDING THE EDITOR OPEN ──────────────────
			Keeping it open and letting the user fix it reads better and is a trap: this runs
			on blur as well as on Enter, and the alert itself takes the focus — so the field
			blurs, refuses, alerts, and blurs again the moment that is dismissed. A loop the
			user cannot leave is a worse bug than the one being reported.

			Reverting costs them what they typed, which with the character filter in front of
			this is a short name — `CON`, `..`, something ending in a dot — rather than an
			afternoon's work.
		*/
		const problem = trimmed
			? (config.value.validateName?.(trimmed, item ?? undefined) ?? null)
			: null;

		if (problem) {
			renamingId.value = null;
			renameValue.value = '';
			say(problem);
			return;
		}

		if (trimmed) {
			const onRename = config.value.onRename;
			if (onRename) {
				if (item) {
					onRename(item, trimmed, getApi());
				}
			} else {
				engine.updateItem(renamingId.value, { name: trimmed });
			}
		}

		renamingId.value = null;
		renameValue.value = '';
	}

	/**
	 * Cancel the rename without saving.
	 */
	function cancelRename(): void {
		renamingId.value = null;
		renameValue.value = '';
	}

	/**
	 * Convenience predicate — returns true if `id` is the active rename target.
	 */
	function isRenaming(id: string): boolean {
		return renamingId.value === id;
	}

	// ----------------------------------------------------------------
	// DOM event bridge
	// VobButton.vue dispatches 'vob:rename-selected' on document with
	// detail.id so any mounted VueOmniBrowser instance can respond.
	// ----------------------------------------------------------------

	function handleRenameEvent(e: Event): void {
		const id = (e as CustomEvent<{ id: string }>).detail?.id;
		if (id) startRename(id);
	}

	document.addEventListener('vob:rename-selected', handleRenameEvent);

	onUnmounted(() => {
		document.removeEventListener('vob:rename-selected', handleRenameEvent);
	});

	// ----------------------------------------------------------------
	// Return
	// ----------------------------------------------------------------

	return {
		renamingId,
		renameValue,
		startRename,
		commitRename,
		cancelRename,
		isRenaming,
	};
}
