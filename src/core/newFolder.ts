/**
 * @file core/newFolder.ts
 * @description Making a folder, once, for the four places that offer it.
 *
 * ── FOUR COPIES, AND THEY HAD DRIFTED ───────────────────────────────────────────────
 * New Folder is on the buttons bar, in the background context menu, in a folder's own context
 * menu, and on whichever key a host binds to `VOB.ACTIONS.NEW_FOLDER`. Each wrote out the same
 * three steps — pick a name, create, open the rename editor — and by the time they were read
 * side by side no two of them agreed:
 *
 *   - the BUTTON used the literal name `New Folder`, so a second one silently collided with
 *     the first, while the other three asked `uniqueChildName`;
 *   - the BUTTON also never called `onCreate`, so in controlled mode it made a row in VOB's
 *     registry that the host never heard about — which is the exact bug `deleteSelected` and
 *     the NEW_FOLDER key action were each separately fixed for, a third time;
 *   - and all four skipped the rename when `onCreate` was present, which is why Greg's
 *     report was *"when adding a new folder, it should automatically be in re-name mode"*:
 *     in this application every browser is controlled, so the rename never fired from here.
 *
 * One function, four callers. The rule that keeps it that way is the same one the project
 * already earned from the wave type keys: one decision written down twice is one too many.
 *
 * ── THE RENAME NEEDS AN ID, AND IN CONTROLLED MODE ONLY THE HOST HAS ONE ────────────
 * Uncontrolled, `createItem` hands back the id it minted. Controlled, the host makes the row
 * in its own store and VOB learns of it when `:data` comes back round — so the library cannot
 * name a row that does not exist yet, and guessing would open the editor on nothing.
 *
 * So `onCreate` may now RETURN the id. A host that knows it gets the rename for free; a host
 * that returns nothing is unchanged and can still dispatch `vob:rename-selected` itself, which
 * is what this application's assets window was already doing by hand.
 */

import type { VobApi, VobConfig } from '../types';
import { type Translate, identityTranslate } from '../i18n.js';
import type { VobEngine } from './useVobEngine';
import type { VobModalState } from './useVobModal';

/** The base name, before `uniqueChildName` has had a look at what is already there. */
export const NEW_FOLDER_NAME = 'New Folder';

/**
 * Whether this browser offers New Folder at all.
 *
 * `readOnly` is the blanket; `allowNewFolder` is the one exception every operating system's
 * save dialog ships. @see VobConfig.allowNewFolder for why that is not a contradiction.
 */
export function canCreateFolder(config: VobConfig): boolean {
	return config.allowNewFolder ?? !(config.readOnly ?? false);
}

/**
 * Make a folder in `parentId`, and give the user a way to name it.
 *
 * ── TWO WAYS TO NAME IT, AND WHICH ONE IS NOT A PREFERENCE ──────────────────────────
 * An editable browser creates `New Folder 2` and opens the rename editor on it, which is what
 * every file manager does: one gesture, and the name is typed over a selection.
 *
 * A READ-ONLY browser that allows this — a save dialog — cannot, and not by oversight:
 * `startRename` refuses outright when `readOnly` is set, because renaming the files you are
 * browsing is exactly what read-only means. So there the name is asked for FIRST, which is
 * also what every operating system's save dialog does. The two are the same gesture arriving
 * at the same place by the only route each has open.
 *
 * @returns the id when one is known synchronously — uncontrolled always, controlled only when
 *   `onCreate` answered with one, and never on the prompted path, which resolves later.
 */
export function createFolder(
	engine: VobEngine,
	parentId: string | null,
	config: VobConfig,
	api: VobApi,
	modal?: VobModalState,
	/*
		── THE TRANSLATOR ARRIVES AS AN ARGUMENT, BECAUSE THIS RUNS ON A CLICK ─────────
		`useT()` is an injection and an injection needs an active component instance; this
		function is called from a menu action, a keyboard handler and a button's `action`,
		all of which run long after setup. Every one of those four call sites already holds
		a `t` of its own, so the shortest honest path is to be handed one — and the default
		keeps the prompt readable for a host that has not provided a translator at all.
	*/
	t: Translate = identityTranslate,
): string | null {
	const suggested = engine.uniqueChildName(NEW_FOLDER_NAME, parentId);

	if (config.readOnly && modal) {
		void modal.prompt(t('Name the new folder'), suggested).then((typed) => {
			/*
				The same two rules the inline rename field applies, because this is the other
				place a folder name is typed and a rule that holds in one box and not the
				other is a rule nobody can learn. @see useInlineRename.

				Characters first and silently — a prompt has no keystroke hook to filter in,
				so they come out here instead — then the whole name, which can still be
				refused for something the characters cannot show: `CON`, a trailing dot, or
				nothing at all once the illegal parts are gone.
			*/
			const name = stripIllegal(typed ?? '', config).trim();
			if (!name) return;

			const problem = config.validateName?.(name) ?? null;
			if (problem) {
				void modal.alert(problem);
				return;
			}

			make(engine, parentId, config, api, name);
		});
		return null;
	}

	const id = make(engine, parentId, config, api, suggested);
	if (id) beginRename(id);
	return id;
}

/**
 * Take out the characters a name may never hold.
 *
 * Shared shape with the rename field's watch, and for the same reason it is silent there:
 * the character not being in the box is its own explanation. @see VobConfig.illegalNameChars.
 *
 * @param value what the user typed
 * @param config the browser's config, which may carry the pattern
 * @returns the value with nothing illegal left in it
 */
function stripIllegal(value: string, config: VobConfig): string {

	const illegal = config.illegalNameChars;
	if (!illegal) return value;

	// Non-global would take only the first, leaving the second backslash of a paste behind.
	const every = illegal.global ? illegal : new RegExp(illegal.source, `${illegal.flags}g`);
	return value.replace(every, '');
}

/** The creation itself: through `onCreate` when the host owns the data, or into the registry. */
function make(
	engine: VobEngine,
	parentId: string | null,
	config: VobConfig,
	api: VobApi,
	name: string,
): string | null {
	const onCreate = config.onCreate;
	return onCreate
		? onCreate('folder', name, parentId, api) ?? null
		: engine.createItem({ type: 'folder', name, parentId }) ?? null;
}

/**
 * Ask whichever view is mounted to open its rename editor on this row.
 *
 * ── ON A TIMEOUT, AND THE TIMEOUT IS NOT SUPERSTITION ───────────────────────────────
 * The row has just been added to the data; the element that carries the editor does not exist
 * until Vue has flushed and rendered. `useInlineRename` listens on `document` and sets the id
 * either way, but each view's input is mounted by a `v-if` on that id, and the focus directive
 * runs when the input appears — so dispatching inside the same tick sets a flag nothing is yet
 * watching, and the editor opens unfocused. A macrotask is after the flush, after the paint,
 * and after the host's own `:data` round trip in controlled mode.
 */
export function beginRename(id: string): void {
	setTimeout(() => {
		document.dispatchEvent(new CustomEvent('vob:rename-selected', { detail: { id } }));
	}, 0);
}
