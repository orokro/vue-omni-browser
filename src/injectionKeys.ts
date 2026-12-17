/**
 * @file injectionKeys.ts
 * @description Single source of truth for all Vue injection keys used by VueOmniBrowser.
 *
 * ALL InjectionKey symbols are defined here. No composable or component defines
 * its own — they import from this file. This guarantees that provide() and inject()
 * always operate on the same Symbol reference (reference equality is required).
 *
 * Usage in a child component:
 *   import { VOB_ENGINE_KEY, VOB_NAVIGATION_KEY } from '../../injectionKeys';
 *   const engine = inject(VOB_ENGINE_KEY)!;
 */

import type { InjectionKey, Ref, ComputedRef } from 'vue';
import type { VobApi, VobConfig, VobDataSpec } from './types';
import type { VobEngine } from './core/useVobEngine';
import type { VobNavigation } from './core/useNavigation';
import type { VobSelection } from './core/useSelection';
import type { VobSortFilter } from './core/useSortFilter';
import type { VobViewModeState } from './core/useViewMode';
import type { VobClipboardState } from './core/useClipboard';
import type { VobInlineRenameState } from './core/useInlineRename';
import type { VobModalState } from './core/useVobModal';
import type { VobContextMenuState } from './core/useContextMenu';
import type { VobOpenItemState } from './core/useOpenItem';
import type { VobDragDropState } from './core/useDragDrop';
import type { VobViewport } from './core/useViewport';
import type { VobVisibleItems } from './core/useVisibleItems';
import type { VobPathBarState } from './types';

export const VOB_ENGINE_KEY: InjectionKey<VobEngine> = Symbol('vob-engine');
export const VOB_NAVIGATION_KEY: InjectionKey<VobNavigation> = Symbol('vob-navigation');
export const VOB_SELECTION_KEY: InjectionKey<VobSelection> = Symbol('vob-selection');
export const VOB_SORT_FILTER_KEY: InjectionKey<VobSortFilter> = Symbol('vob-sort-filter');
export const VOB_VIEW_MODE_KEY: InjectionKey<VobViewModeState> = Symbol('vob-view-mode');
export const VOB_CLIPBOARD_KEY: InjectionKey<VobClipboardState> = Symbol('vob-clipboard');

/** The nav bar's path input, so a host key can open it. @see VobPathBarState. */
export const VOB_PATH_BAR_KEY: InjectionKey<VobPathBarState> = Symbol('vob-path-bar');

/** The resolved config ref, provided by VueOmniBrowser.vue. */
export const VOB_CONFIG_KEY: InjectionKey<Ref<VobConfig>> = Symbol('vob-config');

/** The resolved dataSpec ref, provided by VueOmniBrowser.vue. */
export const VOB_DATA_SPEC_KEY: InjectionKey<Ref<VobDataSpec>> = Symbol('vob-data-spec');

/** The inline rename state, provided by VueOmniBrowser.vue. */
export const VOB_INLINE_RENAME_KEY: InjectionKey<VobInlineRenameState> = Symbol('vob-inline-rename');

/** The modal state (confirm/prompt dialogs), provided by VueOmniBrowser.vue. */
export const VOB_MODAL_KEY: InjectionKey<VobModalState> = Symbol('vob-modal');

/** The context menu state, provided by VueOmniBrowser.vue. */
export const VOB_CONTEXT_MENU_KEY: InjectionKey<VobContextMenuState> = Symbol('vob-context-menu');

/** The shared open-item handler (double-click / Enter / context menu Open). */
export const VOB_OPEN_ITEM_KEY: InjectionKey<VobOpenItemState> = Symbol('vob-open-item');

/**
 * Drag-and-drop state (vue-pick-n-plop integration).
 * Provides draggableOpts / dropzoneOpts / isDragging / isDraggingItem.
 * Available even when PNP is not installed — all methods return no-op values.
 */
export const VOB_DRAG_DROP_KEY: InjectionKey<VobDragDropState> = Symbol('vob-drag-drop');

/**
 * The browser's own public API, as a lazy getter.
 *
 * Lazy because the API object is assembled from state that is still being built when the
 * composables are created — the same reason `useContextMenu` takes `getApi` rather than the
 * API itself. A component that needs to hand the host an API alongside a callback reaches for
 * this. @see createFolder, which is the first such caller.
 */
export const VOB_API_KEY: InjectionKey<() => VobApi> = Symbol('vob-api');

/**
 * What the active view can tell the keyboard about itself: how big a page is, and how to
 * bring an item into sight. Registered by whichever view is mounted. @see useViewport.
 */
export const VOB_VIEWPORT_KEY: InjectionKey<VobViewport> = Symbol('vob-viewport');

/**
 * The one answer to "what is on screen" — filtered, sorted, and capped if it is a deep search.
 *
 * Every view and the keyboard read THIS rather than each composing the pipeline themselves,
 * which is both four times less work per keystroke and one place where the scope is decided.
 * @see useVisibleItems, which carries the measurement that made it worth doing.
 */
export const VOB_VISIBLE_KEY: InjectionKey<VobVisibleItems> = Symbol('vob-visible');

/**
 * Theme helpers for Teleport-based overlays.
 * Provides themeClass (CSS class name) and overlayStyle (inline CSS vars object)
 * so components rendered outside .vob-container still receive the correct theme.
 */
export const VOB_THEME_KEY: InjectionKey<{
	themeClass: ComputedRef<string>;
	overlayStyle: ComputedRef<Record<string, string>>;
}> = Symbol('vob-theme');
