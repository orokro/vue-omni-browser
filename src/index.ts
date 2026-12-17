/**
 * @file index.ts
 * @description Public entry point for the vue-omni-browser library.
 *
 * Usage:
 *   import { VOB, VueOmniBrowser } from 'vue-omni-browser';
 */

// ----------------------------------------------------------------
// Constants (primary consumer-facing namespace)
// ----------------------------------------------------------------
export { VOB } from './constants';
export type { VobRowType, VobViewMode, VobAction, VobButtonId, VobDataMode } from './constants';

// ----------------------------------------------------------------
// All public TypeScript interfaces
// ----------------------------------------------------------------
export type {
	// Icon
	VobIconSpec,
	// Item models
	VobItem,
	VobHierarchicalItemInput,
	VobFlatItemInput,
	VobItemInput,
	// DataSpec
	VobTypeDefinition,
	VobDataSpec,
	VobMetaKeyDefinition,
	VobTypeContextMenu,
	// Menus & Buttons
	VobSeparator,
	VobItemSpec,
	VobMenuEntry,
	VobContextMenuConfig,
	// Keyboard
	VobKeyboardShortcut,
	// Row definitions
	VobNavBarRow,
	VobButtonsBarRow,
	VobContentRow,
	VobStatusBarRow,
	VobCustomBarRow,
	VobRowDefinition,
	VobViewModeSettings,
	VobZoomSettings,
	VobFilterSettings,
	// Config
	VobConfig,
	VobModals,
	// Path handlers
	VobPathHandler,
	VobPathTarget,
	// Theme
	VobTheme,
	VobThemePreset,
	// Contexts
	VobActionContext,
	VobStatusContext,
	// Clipboard
	VobClipboard,
	// Public API
	VobApi,
	// Drag and drop
	VobDragContext,
	VobExternalDropContext,
	VobDropContext,
} from './types';

// ----------------------------------------------------------------
// Main component
// ----------------------------------------------------------------
export { default as VueOmniBrowser } from './components/VueOmniBrowser.vue';

// ----------------------------------------------------------------
// Injection keys — for consumers building custom child components
// All keys are now sourced from the single injectionKeys.ts module.
// ----------------------------------------------------------------
export {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SELECTION_KEY,
	VOB_SORT_FILTER_KEY,
	VOB_VIEW_MODE_KEY,
	VOB_CLIPBOARD_KEY,
	VOB_CONFIG_KEY,
	VOB_DATA_SPEC_KEY,
	VOB_INLINE_RENAME_KEY,
	VOB_MODAL_KEY,
	VOB_CONTEXT_MENU_KEY,
	VOB_THEME_KEY,
	VOB_OPEN_ITEM_KEY,
	VOB_DRAG_DROP_KEY,
	VOB_API_KEY,
	VOB_VIEWPORT_KEY,
} from './injectionKeys';

// ----------------------------------------------------------------
// Composable return types — for consumers building custom child components
// ----------------------------------------------------------------
export type { VobEngine } from './core/useVobEngine';
export type { VobNavigation } from './core/useNavigation';
export type { VobSelection } from './core/useSelection';
export type { VobClipboardState } from './core/useClipboard';
export type { VobModalState } from './core/useVobModal';
export type { VobContextMenuState, ResolvedContextEntry } from './core/useContextMenu';
export type { VobOpenItemState } from './core/useOpenItem';
export type { VobDragDropState } from './core/useDragDrop';
export type { VobViewport } from './core/useViewport';

/*
	── THE TYPE-AHEAD RULE, EXPORTED AS FUNCTIONS ──────────────────────────────────────
	Not because a host is expected to reimplement the keyboard, but because these are the one
	piece of behaviour in the package that is pure arithmetic over a list of names — so a host
	building its own list view beside the browser can match it exactly rather than approximate
	it, and the test suite can reach them without mounting anything.
*/
export {
	TYPE_AHEAD_IDLE, TYPE_AHEAD_MS, type TypeAheadState,
	isTypeAheadKey, isTypeAheadRepeat, typeAheadMatch, typeAheadPush, typeAheadTarget,
} from './core/typeAhead';
export { NEW_FOLDER_NAME, beginRename, canCreateFolder, createFolder } from './core/newFolder';

/*
	── THE TRANSLATION SEAM ────────────────────────────────────────────────────────────
	A host provides a translator and every string this library shows goes through it; a host
	that provides nothing gets exactly the English in the templates, because the default is the
	identity function. @see src/i18n.ts, which carries the whole argument.
*/
export { T_KEY, identityTranslate, useT } from './i18n';
export type { Translate } from './i18n';
