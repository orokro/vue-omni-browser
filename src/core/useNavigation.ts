/**
 * @file core/useNavigation.ts
 * @description History stack and navigation state for VueOmniBrowser.
 *
 * Navigation is path-ID based internally: the "current location" is always
 * represented as an ordered array of item IDs from root → current folder.
 * The human-readable path string is derived from this on demand.
 *
 * History is a simple array of snapshots. Back/Forward moves a pointer through it;
 * navigating to a new location truncates any "forward" history (as browsers do).
 *
 * Column view writes column-stack snapshots to history so that switching to
 * another view mode and back restores the full column state. The active path
 * in column view is always the rightmost column's selection.
 *
 * Injection key: VOB_NAVIGATION_KEY
 */

import { ref, computed, nextTick, watch, type Ref } from 'vue';
import type { VobEngine } from './useVobEngine';
import type { VobConfig, VobPathTarget } from '../types';
import { pathIdsToString, pathStringToIds } from '../utils/pathUtils';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

/**
 * A single entry in the history stack.
 * For column view, `columnStack` stores all column paths simultaneously.
 */
export interface NavigationSnapshot {
	/** The active path (root → current folder) as ID array. */
	pathIds: string[];
	/**
	 * For column view only: the full ordered stack of paths, one per visible column.
	 * `pathIds` equals the last entry in this array when in column view.
	 */
	columnStack?: string[][];
}

export interface VobNavigation {
	/** The current path as an ordered array of item IDs. Root = []. */
	currentPathIds: Readonly<Ref<string[]>>;
	/** The ID of the deepest folder in the current path (i.e. what's open). Null = root. */
	currentFolderId: Readonly<Ref<string | null>>;
	/**
	 * A human-readable `/`-delimited string derived from currentPathIds.
	 * Only unambiguous when allowDuplicateNames is false.
	 */
	currentPathString: Readonly<Ref<string>>;
	/** True when there is a previous history entry to go back to. */
	canGoBack: Readonly<Ref<boolean>>;
	/** True when there is a next history entry to go forward to. */
	canGoForward: Readonly<Ref<boolean>>;
	/** True when the current path has at least one segment (not at root). */
	canGoUp: Readonly<Ref<boolean>>;

	// Column view state
	/** The full column stack (column view only). Empty when not in column view. */
	columnStack: Readonly<Ref<string[][]>>;

	/**
	 * Navigate to the given path, pushing a new history entry.
	 * @param pathIds - Ordered array of item IDs representing the destination.
	 * @param columnStack - If supplied, also updates the column view stack.
	 */
	navigateTo: (pathIds: string[], columnStack?: string[][]) => void;
	/**
	 * Navigate to a location by path string (e.g. '/Assets/Textures').
	 *
	 * Resolved by `resolvePath`, so a consumer's `pathHandlers` are consulted when this
	 * browser's own name matching cannot read the string. A destination that names a file
	 * selects it on arrival.
	 *
	 * @returns True if navigation succeeded, false if nothing could resolve the path.
	 */
	navigateToPath: (pathString: string) => boolean;
	/**
	 * Where a path string leads, without going there.
	 *
	 * This browser's own parser first — a `/`-delimited path of names, which is the shape it
	 * documents and the one a breadcrumb produces — then each of `config.pathHandlers` in
	 * turn, then null. Exposed because "can this string be resolved" is a question a host UI
	 * may want to ask (to enable a button, say) without moving the view.
	 */
	resolvePath: (pathString: string) => VobPathTarget | null;
	/** Move one step back in history. No-ops if already at the earliest entry. */
	back: () => void;
	/** Move one step forward in history. No-ops if at the latest entry. */
	forward: () => void;
	/** Navigate to the parent of the current location. No-ops at root. */
	up: () => void;
	/** Navigate to the root (empty path). */
	goToRoot: () => void;
	/**
	 * Called by the engine whenever the registry is rebuilt.
	 * Repairs the current path to the nearest valid ancestor.
	 */
	onRegistryChanged: () => void;
}

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

/** What navigation needs from the rest of the browser. @see useNavigation. */
export interface NavigationHooks {
	/**
	 * Set the selection, for a path that named a file. Supplied by `VueOmniBrowser`, which is
	 * where navigation and selection meet — this composable deliberately owns neither.
	 *
	 * Optional, so a navigation built without it simply does not select; `pathIds` is the half
	 * that matters and the half every caller gets.
	 */
	select?: (ids: string[]) => void;
}

/**
 * Creates and returns the navigation state for a VueOmniBrowser instance.
 *
 * @param engine - The VobEngine instance (provides registry and repairPath).
 * @param config - The reactive config ref.
 * @param hooks - Optional wiring to the rest of the browser. @see NavigationHooks.
 */
export function useNavigation(
	engine: VobEngine, config: Ref<VobConfig>, hooks: NavigationHooks = {},
): VobNavigation {
	// The ordered history stack of location snapshots.
	const history = ref<NavigationSnapshot[]>([{ pathIds: [] }]);

	// Pointer into `history.value`. Points at the "current" entry.
	const historyIndex = ref(0);

	// ----------------------------------------------------------------
	// Derived current state
	// ----------------------------------------------------------------

	const currentSnapshot = computed<NavigationSnapshot>(
		() => history.value[historyIndex.value] ?? { pathIds: [] },
	);

	const currentPathIds = computed<string[]>(() => currentSnapshot.value.pathIds);

	const currentFolderId = computed<string | null>(
		() => currentPathIds.value[currentPathIds.value.length - 1] ?? null,
	);

	const currentPathString = computed<string>(() =>
		pathIdsToString(currentPathIds.value, engine.registry.value, engine.nameOf),
	);

	const columnStack = computed<string[][]>(() => currentSnapshot.value.columnStack ?? []);

	const canGoBack = computed(() => historyIndex.value > 0);
	const canGoForward = computed(() => historyIndex.value < history.value.length - 1);
	const canGoUp = computed(() => currentPathIds.value.length > 0);

	// ----------------------------------------------------------------
	// Navigation actions
	// ----------------------------------------------------------------

	/**
	 * Pushes a new snapshot to the history stack at the current pointer,
	 * discarding any "forward" entries that existed beyond it.
	 */
	function pushSnapshot(snapshot: NavigationSnapshot): void {
		// Discard forward history.
		history.value = history.value.slice(0, historyIndex.value + 1);
		history.value.push(snapshot);
		historyIndex.value = history.value.length - 1;
	}

	/**
	 * Navigate to a new location by ID path, optionally with a column stack.
	 */
	function navigateTo(pathIds: string[], incomingColumnStack?: string[][]): void {
		pushSnapshot({
			pathIds,
			columnStack: incomingColumnStack,
		});
	}

	/**
	 * Where a path string leads, or null.
	 *
	 * ── THE ORDER IS THE WHOLE DESIGN, AND IT IS DELIBERATE ─────────────────────────
	 * Our own parser first, so a browser with handlers behaves exactly as it did for every
	 * path it could already read and a handler cannot shadow the documented form. Then each
	 * handler in turn, first claim wins. Then null, which leaves the caller where it was —
	 * today's behaviour as the floor, so nothing regresses for a string nobody can read.
	 *
	 * `allowDuplicateNames` disables only OUR parse, not the handlers: a name path is
	 * ambiguous when siblings may share names, and an id chain from a handler is not. That is
	 * also why the warning below is no longer unconditional — with a handler registered there
	 * is nothing wrong with asking.
	 */
	function resolvePath(pathString: string): VobPathTarget | null {
		if (!config.value.allowDuplicateNames) {
			const own = pathStringToIds(pathString, engine.registry.value);
			if (own) return { pathIds: own };
		}

		for (const handler of config.value.pathHandlers ?? []) {
			const target = handler(pathString);
			if (target) return target;
		}

		return null;
	}

	/** Navigate by path string. @see resolvePath for what can read one. */
	function navigateToPath(pathString: string): boolean {
		const target = resolvePath(pathString);

		if (!target) {
			console.warn(
				`[VueOmniBrowser] navigateToPath: could not resolve path "${pathString}" to a valid ID sequence.`
				+ (config.value.allowDuplicateNames
					? ' Name paths are ambiguous when allowDuplicateNames is enabled; register a pathHandler'
						+ ' or use navigateTo(idArray) instead.'
					: ''),
			);
			return false;
		}

		navigateTo(target.pathIds);

		/*
			── AFTER THE FLUSH, BECAUSE A FOLDER CHANGE CLEARS THE SELECTION ───────────
			`VueOmniBrowser` watches the path and clears the selection when it changes, which is
			the right rule and is exactly what a navigate-and-select collides with: setting it
			here synchronously means the watcher wipes it a tick later, and the file a user
			pasted the path of is quietly not selected.

			`nextTick` and not the watcher itself, because the watcher does not run at all when
			the path did not change — pasting the path of a file in the folder you are already
			looking at is a perfectly ordinary thing to do.

			And by id rather than by item: with a `dataLoader` the row does not exist yet.
			@see VobPathTarget, where that is argued.
		*/
		const leaf = target.selectId;
		if (leaf) void nextTick(() => hooks.select?.([leaf]));

		return true;
	}

	/** Move backward in history. */
	function back(): void {
		if (!canGoBack.value) return;
		historyIndex.value--;
	}

	/** Move forward in history. */
	function forward(): void {
		if (!canGoForward.value) return;
		historyIndex.value++;
	}

	/** Navigate to the parent of the current folder. */
	function up(): void {
		if (!canGoUp.value) return;
		const parentPath = currentPathIds.value.slice(0, -1);
		navigateTo(parentPath);
	}

	/** Navigate to the root. */
	function goToRoot(): void {
		navigateTo([]);
	}

	// ----------------------------------------------------------------
	// Registry change handling — path repair
	// ----------------------------------------------------------------

	/**
	 * Called by the engine's registryVersion watcher.
	 * Silently repairs the current path to the nearest valid ancestor.
	 * If the path is already valid, does nothing (no spurious history entry).
	 */
	function onRegistryChanged(): void {
		/*
			── A LAZY SOURCE OWNS ITS OWN PATH ────────────────────────────────────────
			Repair asks the registry whether each id in the path still exists, which is the
			right question when `:data` IS the dataset: an id that is not in it has genuinely
			gone, and leaving the user in a folder that no longer exists is worse than moving
			them up to one that does.

			With a `dataLoader` the question is wrong, because "not in the registry" means
			"not read yet" far more often than it means "gone" — and the registry changes on
			every load, so the repair runs at exactly the moment the path is most incomplete.
			Navigating into an unvisited folder truncated the path to the root while that
			folder's own listing was still in flight; Greg: *"it defaults to showing system://
			with all the drives. I have to go back and then re-enter the folder to see its
			contents."* A sidebar jump was worse — none of the ancestors were loaded, so the
			whole chain was thrown away and the first click always landed at the root.

			So under a loader the host owns the path. A folder that really has gone reports
			itself when its listing fails, which is a sentence with a Retry on it rather than
			a silent move. @see useDataLoader.
		*/
		if (config.value.dataLoader) return;

		const repaired = engine.repairPath(currentPathIds.value);

		// Only push if the path actually changed — avoids polluting history.
		if (repaired.length !== currentPathIds.value.length) {
			// Replace the current history entry in-place (not a navigable event).
			history.value[historyIndex.value] = {
				pathIds: repaired,
				// Prune column stack to match the repaired depth.
				columnStack: currentSnapshot.value.columnStack?.slice(0, repaired.length),
			};
		}
	}

	// Watch registryVersion so we repair the path whenever the dataset is rebuilt.
	watch(engine.registryVersion, () => {
		onRegistryChanged();
	});

	// ----------------------------------------------------------------
	// Return
	// ----------------------------------------------------------------

	return {
		currentPathIds,
		currentFolderId,
		currentPathString,
		canGoBack,
		canGoForward,
		canGoUp,
		columnStack,
		navigateTo,
		navigateToPath,
		resolvePath,
		back,
		forward,
		up,
		goToRoot,
		onRegistryChanged,
	};
}
