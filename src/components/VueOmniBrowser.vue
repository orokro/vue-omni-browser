<script setup lang="ts">

// Every string this component shows goes through the host's translator, or
// through the identity default when there is none. @see src/i18n.ts.
import { useT } from '../i18n';
const t = useT();
/**
 * VueOmniBrowser.vue
 * The root component. Orchestrates the layout shell and provides all
 * shared state to child components via Vue's provide/inject system.
 *
 * Responsibilities:
 *  - Accept :config, :data-spec, :data, :theme props
 *  - Initialise all composables and provide them to the tree
 *  - Render rows from config.rows in declared order
 *  - Apply the :theme prop as CSS custom properties on the root element
 *  - Manage the global loading overlay
 *  - Expose the VobApi via defineExpose
 *  - Load the Material Icons font (bundled via material-icons npm package)
 */

import { ref, shallowRef, computed, provide, watch, type Ref } from 'vue';
import type {
	VobConfig,
	VobDataSpec,
	VobHierarchicalItemInput,
	VobFlatItemInput,
	VobTheme,
	VobApi,
	VobItem,
	VobPathBarState,
} from '../types';
import { VOB, type VobViewMode } from '../constants';
import { useVobEngine } from '../core/useVobEngine';
import { useNavigation } from '../core/useNavigation';
import { useSelection } from '../core/useSelection';
import { useSortFilter } from '../core/useSortFilter';
import { useViewMode } from '../core/useViewMode';
import { useDataLoader } from '../core/useDataLoader';
import { useSearchLoader } from '../core/useSearchLoader';
import { useVisibleItems } from '../core/useVisibleItems';
import { useClipboard } from '../core/useClipboard';
import { useInlineRename } from '../core/useInlineRename';
import { useVobModal } from '../core/useVobModal';
import { useContextMenu } from '../core/useContextMenu';
import { useKeyboardShortcuts } from '../core/useKeyboardShortcuts';
import { useOpenItem } from '../core/useOpenItem';
import { useDragDrop } from '../core/useDragDrop';
import { useViewport } from '../core/useViewport';
import { PNPDragLayer } from 'vue-pick-n-plop';
import {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SELECTION_KEY,
	VOB_SORT_FILTER_KEY,
	VOB_VIEW_MODE_KEY,
	VOB_CLIPBOARD_KEY,
	VOB_CONFIG_KEY,
	VOB_PATH_BAR_KEY,
	VOB_DATA_SPEC_KEY,
	VOB_INLINE_RENAME_KEY,
	VOB_MODAL_KEY,
	VOB_CONTEXT_MENU_KEY,
	VOB_THEME_KEY,
	VOB_OPEN_ITEM_KEY,
	VOB_DRAG_DROP_KEY,
	VOB_VIEWPORT_KEY,
	VOB_VISIBLE_KEY,
	VOB_API_KEY,
} from '../injectionKeys';
import NavBar from './rows/NavBar.vue';
import ButtonsBar from './rows/ButtonsBar.vue';
import StatusBar from './rows/StatusBar.vue';
import CustomBar from './rows/CustomBar.vue';
import ContentArea from './content/ContentArea.vue';
import VobModal from './VobModal.vue';
import VobContextMenu from './VobContextMenu.vue';

import '../styles/main.scss';
// Material Icons font — bundled locally via the material-icons npm package.
// The font files only download from the user's server when the browser actually
// encounters a .material-icons element, so there's no cost when icons aren't used.
// The enableMaterialIcons config flag controls rendering in VobIcon.vue, not loading.
// Only the FILLED set: `.material-icons` is the one class this library renders. The package's
// all-in-one `material-icons.css` also carries outlined, round, sharp and two-tone, and library
// mode inlines every font it names, which made `style.css` 2.5 MB for one icon style.
import 'material-icons/iconfont/filled.css';

// ----------------------------------------------------------------
// Props & emits
// ----------------------------------------------------------------

const props = withDefaults(defineProps<{
	config?: VobConfig;
	dataSpec?: VobDataSpec;
	data?: VobHierarchicalItemInput[] | VobFlatItemInput[];
	theme?: VobTheme | 'light' | 'dark';
	/**
	 * Optional stable identifier for this browser instance.
	 * Surfaced in VobDragContext.sourceInstanceId so external drop zones can
	 * distinguish which browser a drag originated from when multiple instances
	 * share the same page.
	 */
	instanceId?: string;

	// ------------------------------------------------------------
	// Controlled chrome props — let a host wrap VOB with its own
	// search box / view-mode picker / type-filter dropdown and
	// drive the internal state through props instead of the built-
	// in chrome rows. Each is bidirectional via Vue 3 named
	// v-model: the prop seeds + tracks state, and the
	// matching `update:<prop>` event fires whenever VOB changes
	// the value internally (e.g. user picks a view mode from the
	// context menu). Hosts can use plain props for a one-way
	// controlled binding, or v-model:viewMode etc. for two-way.
	// ------------------------------------------------------------

	/**
	 * Live search query text. When non-empty, items are filtered to
	 * those whose name contains this string (case-insensitive).
	 * Combine with `recursiveSearch` to search across the whole
	 * dataset rather than just the current folder.
	 */
	searchQuery?: string;

	/**
	 * If true, a search looks under the current folder rather than only in it.
	 *
	 * ── IT MEANS "HERE AND BELOW", AND THE NOTE THAT USED TO BE HERE SAID OTHERWISE ──
	 * This prop spent a long time declared, plumbed to `sortFilter` and read by nothing,
	 * under a note promising "across every item in the registry" in a follow-up. It is
	 * implemented now, and with the narrower scope on purpose: a browser rooted at a drive
	 * cannot answer "every item in the registry" at all, and from the root the two readings
	 * are the same list. So the whole-library search is the degenerate case of this one.
	 *
	 * With a `dataLoader`, the registry holds only what has been visited — so the walk alone
	 * searches what is loaded. `config.searchLoader` is what fills that in: the host is asked
	 * the deep question, and its answer is grafted into the registry so the same walk finds it.
	 * Both run, and on a lazy source the walk's own contribution is simply small.
	 * @see VobConfig.searchLoader, useSearchLoader, and `getDescendantIds`.
	 */
	recursiveSearch?: boolean;

	/** Active view mode (`'list' | 'details' | 'icons' | 'tree' | 'columns'`). */
	viewMode?: VobViewMode;

	/**
	 * How big the ICONS view draws its cells. 1 is the design size.
	 *
	 * The state has always existed — `useViewMode` holds it, `IconView` scales every cell by
	 * it, and the built-in ButtonsBar has a slider for it. What was missing is a way for a
	 * host that hides that bar to reach it: Noodle draws its own chrome, so the zoom was a
	 * feature only the library's own toolbar could offer.
	 *
	 * Bound exactly like `viewMode` — pass it one-way to control it, or `v-model:zoom` for
	 * two-way. Clamped to the configured min and max on the way in. @see VobZoomSettings.
	 */
	zoom?: number;

	/**
	 * Active type-filter slug. Items whose `type` doesn't match are
	 * hidden. Pass `null` (the default) to show every type.
	 */
	typeFilter?: string | null;

	/**
	 * Currently selected item IDs. Use as a one-way prop to drive
	 * selection externally (e.g. "select-all-by-name" feature in
	 * a host toolbar) or as a Vue 3 named v-model
	 * (`v-model:selection="..."`) to subscribe reactively to the
	 * user's in-VOB selection — typically wired into a host's
	 * Inspector / properties panel so it can show metadata for
	 * whatever the user just clicked on.
	 *
	 * The matching `update:selection` event is also fired with a
	 * second payload — the resolved `VobItem[]` — so non-v-model
	 * listeners can grab the rich items without a second lookup.
	 */
	selection?: string[];
}>(), {
	config: () => ({}),
	dataSpec: () => ({ types: [] }),
	data: () => [],
	theme: 'dark',
	instanceId: undefined,
	// `undefined` (not the default empty value) so we can
	// distinguish "host left it alone" from "host explicitly set
	// it to empty". The watchers below only sync inward when the
	// prop is explicitly set.
	searchQuery: undefined,
	recursiveSearch: undefined,
	viewMode: undefined,
	zoom: undefined,
	typeFilter: undefined,
	selection: undefined,
});

const emit = defineEmits<{
	/** Emitted when the internal data changes (create, delete, rename, paste). */
	onDataChanged: [data: VobItem[]];
	/** Emitted when the active path changes. */
	navigate: [pathIds: string[], pathString: string];
	/** Emitted when a new item is created. */
	onCreate: [item: VobItem];
	/** Emitted when items are deleted. */
	onDelete: [items: VobItem[]];
	/** Emitted when an item is renamed. */
	onRename: [item: VobItem, newName: string, oldName: string];
	/** Emitted when items are moved to a new parent. */
	onMove: [items: VobItem[], targetFolderId: string | null];

	// v-model:<prop> companion emits — fired when VOB changes the
	// corresponding state internally (user types in the built-in
	// search input, picks a view mode from the context menu, etc.)
	// so a host doing two-way binding stays in sync.
	'update:searchQuery':     [value: string];
	'update:recursiveSearch': [value: boolean];
	'update:viewMode':        [value: VobViewMode];
	'update:zoom':            [value: number];
	'update:typeFilter':      [value: string | null];
	/**
	 * Selection-changed event. The first payload (the ID array)
	 * satisfies Vue's v-model contract; the second payload is the
	 * resolved `VobItem[]` so non-v-model listeners can grab rich
	 * items without re-looking-them-up.
	 */
	'update:selection':       [ids: string[], items: VobItem[]];
}>();

// ----------------------------------------------------------------
// Normalised reactive prop refs
// The composables need stable Refs, so we wrap the props.
// ----------------------------------------------------------------

const configRef    = computed<VobConfig>(() => props.config ?? {});
const dataSpecRef  = computed<VobDataSpec>(() => props.dataSpec ?? { types: [] });
/*
	── A SHALLOW REF, BECAUSE A `ref` OF THE HOST'S ARRAY IS A COPY OF IT IN PROXIES ─────────
	This was `ref(props.data)`, and `ref` makes its value DEEPLY reactive: the host's plain array
	came back as a proxy, and the engine's watcher then walked it, minting a proxy for every row
	and tracking every field of every one. On a library-sized listing that walk was most of the
	time the browser took to open — 1.25 s to mount over 102,000 rows, measured, against 0.1 s
	without it — and none of it bought anything: the host's array is not reactive, so nothing it
	does to it in place could ever have been seen. @see useVobEngine's `:data` watcher, which is
	where a host that DOES hand in a reactive array still gets its in-place edits noticed.
*/
const dataRef      = shallowRef<VobHierarchicalItemInput[] | VobFlatItemInput[]>(props.data ?? []);

// Keep dataRef in sync when the prop changes externally.
watch(() => props.data, (newData) => {
	dataRef.value = newData ?? [];
}, { deep: false }); // shallow — the engine does its own deep watch

// ----------------------------------------------------------------
// Initialise composables
// ----------------------------------------------------------------

const engine       = useVobEngine(configRef as Ref<VobConfig>, dataSpecRef as Ref<VobDataSpec>, dataRef);
/*
	`select` is how a pasted FILE path ends up highlighting the file: navigation resolves the
	path and this is the only thing it is allowed to do to the selection. The closure reads
	`selection`, declared on the next line — which is safe because it is called from a user
	gesture, long after setup has run, and is the smallest wiring that keeps either composable
	from knowing about the other. @see NavigationHooks.
*/
const navigation   = useNavigation(engine, configRef as Ref<VobConfig>, {
	select: (ids) => selection.setSelection(ids),
});
const selection    = useSelection(engine, configRef as Ref<VobConfig>);
const sortFilter   = useSortFilter();

/*
	The path input's one-way doorbell. Not a composable of its own, because it is a counter and
	a function; @see VobPathBarState for why it is a request rather than a ref into the rows.
*/
const pathBarRequest = ref(0);
const pathBar: VobPathBarState = {
	openRequest: pathBarRequest,
	open: () => { pathBarRequest.value++; },
};
const viewMode     = useViewMode(configRef as Ref<VobConfig>);
/*
	Lazy per-folder loading, for a source that cannot be walked up front — a filesystem, most
	of all. Inert unless `config.dataLoader` is set, in which case it owns the registry and
	`:data` is ignored. @see useDataLoader.
*/
const dataLoading  = useDataLoader(configRef as Ref<VobConfig>, engine, navigation);
/*
	And the other half: a deep search the host answers, for the source that same loader exists
	for. Inert unless `config.searchLoader` is set. Results are grafted into the registry, so
	the views draw them as ordinary rows. @see useSearchLoader.
*/
const searchLoading = useSearchLoader(
	configRef as Ref<VobConfig>, engine, navigation, sortFilter,
);

// ----------------------------------------------------------------
// Controlled chrome props ↔ internal state (bidirectional)
// ----------------------------------------------------------------
//
// Each controlled prop pairs an inward sync (prop → state) with an
// outward sync (state → emit). The "values differ" guard inside
// each watcher is what prevents the two from echo-pinging each
// other forever: once they're in sync, neither watcher re-fires.
//
// Hosts can use these as plain one-way controlled props (set the
// prop, ignore the emit) OR as Vue 3 named v-models
// (`v-model:viewMode="..."`) for two-way binding when the user
// changes state via in-VOB controls (context menu, keyboard, etc.).

// searchQuery
watch(() => props.searchQuery, (val) => {
	if (val !== undefined && val !== sortFilter.searchQuery.value) {
		sortFilter.setSearchQuery(val);
	}
}, { immediate: true });
watch(sortFilter.searchQuery, (val) => {
	if (val !== props.searchQuery) emit('update:searchQuery', val);
});

// recursiveSearch
watch(() => props.recursiveSearch, (val) => {
	if (val !== undefined && val !== sortFilter.recursiveSearch.value) {
		sortFilter.setRecursiveSearch(val);
	}
}, { immediate: true });
watch(sortFilter.recursiveSearch, (val) => {
	if (val !== props.recursiveSearch) emit('update:recursiveSearch', val);
});

// viewMode
watch(() => props.viewMode, (val) => {
	if (val !== undefined && val !== viewMode.viewMode.value) {
		viewMode.setViewMode(val);
	}
}, { immediate: true });
watch(viewMode.viewMode, (val) => {
	if (val !== props.viewMode) emit('update:viewMode', val);
});

// zoom — the same pair, and `immediate` for the same reason: a host that passes one at mount
// means it, and without this it would only take effect on the first CHANGE.
watch(() => props.zoom, (val) => {
	if (val !== undefined && val !== viewMode.zoom.value) {
		viewMode.setZoom(val);
	}
}, { immediate: true });
watch(viewMode.zoom, (val) => {
	if (val !== props.zoom) emit('update:zoom', val);
});

// typeFilter
watch(() => props.typeFilter, (val) => {
	if (val !== undefined && val !== sortFilter.activeTypeFilter.value) {
		sortFilter.setTypeFilter(val);
	}
}, { immediate: true });
watch(sortFilter.activeTypeFilter, (val) => {
	if (val !== props.typeFilter) emit('update:typeFilter', val);
});

// selection — bidirectional. The "values differ" guard works on
// content equality (two arrays with the same ids in the same
// order are considered equal) so a host re-feeding an emitted
// array doesn't echo. We compare via length + every() rather
// than reference identity since both sides are likely to allocate
// fresh arrays on each update.
function sameIdSet(a: string[] | undefined, b: Set<string>): boolean {
	if (!a) return false;
	if (a.length !== b.size) return false;
	for (const id of a) if (!b.has(id)) return false;
	return true;
}
watch(() => props.selection, (val) => {
	if (val !== undefined && !sameIdSet(val, selection.selectedIds.value)) {
		selection.setSelection(val);
	}
}, { immediate: true });
watch(selection.selectedIds, (set) => {
	const ids = [...set];
	if (sameIdSet(props.selection, set)) return;
	emit('update:selection', ids, selection.selectedItems.value);
});
const clipboard    = useClipboard(engine, navigation, configRef as Ref<VobConfig>, () => publicApi);
const inlineRename = useInlineRename(engine, configRef as Ref<VobConfig>, () => publicApi);
const vobModal     = useVobModal();

/**
 * effectiveModal merges config.modals overrides with the built-in VobModal
 * component. If a consumer provides their own confirm/prompt implementations
 * (e.g. using their own UI library), those take precedence.
 */
const effectiveModal = {
	...vobModal,
	confirm: (message: string): Promise<boolean> => {
		const override = configRef.value.modals?.confirm;
		return override ? override(message) : vobModal.confirm(message);
	},
	prompt: (message: string, defaultValue?: string): Promise<string | null> => {
		const override = configRef.value.modals?.prompt;
		return override ? override(message, defaultValue) : vobModal.prompt(message, defaultValue);
	},
	alert: (message: string): Promise<void> => {
		const override = configRef.value.modals?.alert;
		return override ? override(message) : vobModal.alert(message);
	},
};

// openItem — shared "open" action (double-click / Enter / context menu Open).
// getApi is a lazy getter to avoid a circular reference with publicApi declared below.
const openItem = useOpenItem(
	engine,
	navigation,
	selection,
	configRef as Ref<VobConfig>,
	() => publicApi,
);

const contextMenu  = useContextMenu(engine, navigation, selection, clipboard, configRef as Ref<VobConfig>, dataSpecRef as Ref<VobDataSpec>, effectiveModal, openItem.openItem, () => publicApi);

// dragDrop — PNP-based drag-and-drop (no-ops gracefully if vue-pick-n-plop is absent).
/*
	Every instance has an id, whether or not the host gave it one.

	`instanceId` is documented as optional and as a way for EXTERNAL drop zones to tell two
	browsers apart — but `useDragDrop` also uses it to recognise a drag that came from this
	same instance, and an undefined id can never match itself. So a browser with no id
	classified its own drags as foreign: dragging a file into a folder inside ONE browser did
	nothing at all unless the host had thought to pass an `instanceId` or a `dataSourceKey`,
	neither of which is presented as the thing that makes moving work.

	Generating one keeps the prop's documented meaning — a host that wants a stable name across
	remounts still passes one — and makes the common case behave.
*/
const instanceId = props.instanceId ?? `vob-${crypto.randomUUID()}`;
// NOTE: publicApi is declared below. The lazy getter `() => publicApi` is safe
// because it is only *called* during drop events (after setup completes).
const dragDrop = useDragDrop(
	engine,
	navigation,
	selection,
	configRef as Ref<VobConfig>,
	dataSpecRef as Ref<VobDataSpec>,
	instanceId,
	() => publicApi,
);

/**
 * PNPDragLayer teleports drag ghost elements to <body>.
 * When vue-pick-n-plop is not installed, the alias resolves to pnpStub.ts
 * which exports null for PNPDragLayer, so the v-if guard keeps it out of
 * the DOM entirely.
 */
const pnpDragLayer = PNPDragLayer;

// containerEl is used by useKeyboardShortcuts to scope shortcuts to this instance.
const containerEl = ref<HTMLElement | null>(null);

/*
	What the mounted view can tell the keyboard about itself. Made here and provided below, so
	it exists before any view mounts into it — a view registering with an object that does not
	exist yet is the one ordering mistake this arrangement can make. @see useViewport.
*/
const viewport = useViewport();

/*
	What is on screen, computed ONCE. Every view and the keyboard read this instead of each
	composing `applyToItems(searchingBelow ? getDescendants : getChildren)` for itself — which
	was four copies of one scope decision, and on a library-sized registry four passes of the
	most expensive computation in the browser per keystroke. @see useVisibleItems.
*/
const visible = useVisibleItems(
	configRef as Ref<VobConfig>, dataSpecRef as Ref<VobDataSpec>, engine, navigation, sortFilter,
);

useKeyboardShortcuts(
	containerEl,
	visible,
	engine,
	navigation,
	selection,
	clipboard,
	inlineRename,
	configRef as Ref<VobConfig>,
	effectiveModal,
	openItem.openItem,
	() => publicApi,
	viewport,
);

// ----------------------------------------------------------------
// Provide to all descendants
// ----------------------------------------------------------------

provide(VOB_ENGINE_KEY,        engine);
provide(VOB_NAVIGATION_KEY,    navigation);
provide(VOB_SELECTION_KEY,     selection);
provide(VOB_SORT_FILTER_KEY,   sortFilter);
provide(VOB_VIEW_MODE_KEY,     viewMode);
provide(VOB_CLIPBOARD_KEY,     clipboard);
provide(VOB_PATH_BAR_KEY,      pathBar);
provide(VOB_CONFIG_KEY,        configRef as Ref<VobConfig>);
provide(VOB_DATA_SPEC_KEY,     dataSpecRef as Ref<VobDataSpec>);
provide(VOB_INLINE_RENAME_KEY, inlineRename);
provide(VOB_MODAL_KEY,         effectiveModal);
provide(VOB_CONTEXT_MENU_KEY,  contextMenu);
provide(VOB_OPEN_ITEM_KEY,     openItem);
provide(VOB_DRAG_DROP_KEY,     dragDrop);
provide(VOB_VIEWPORT_KEY,      viewport);
provide(VOB_VISIBLE_KEY,       visible);
provide(VOB_API_KEY,           () => publicApi);
// VOB_THEME_KEY is provided after themeClass + overlayStyle are declared below.

// ----------------------------------------------------------------
// Emit events when the path or data changes
// ----------------------------------------------------------------

watch(navigation.currentPathIds, (pathIds) => {
	emit('navigate', pathIds, navigation.currentPathString.value);
	// Clear selection when the folder changes.
	selection.clearSelection();
});

// Emit onDataChanged only on internal user-driven mutations (create, delete,
// rename, move). Watching mutationVersion rather than registry means that
// re-ingesting the :data prop (e.g. when the parent feeds onDataChanged items
// back into :data) does NOT re-trigger the event, breaking the update loop.
watch(engine.mutationVersion, () => {
	emit('onDataChanged', [...engine.registry.value.values()]);

	// Granular emits
	const mutation = engine.lastMutation.value;
	if (!mutation) return;

	switch (mutation.type) {
		case 'create':
			emit('onCreate', mutation.payload);
			break;
		case 'delete':
			emit('onDelete', mutation.payload);
			break;
		case 'update':
			// For rename specifically, we check if the name changed.
			// Currently rename is the only 'update' in the core.
			emit('onRename', mutation.payload, mutation.payload.name, ''); // Old name not easily available here, but payload is fresh
			break;
		case 'move':
			emit('onMove', mutation.payload.items, mutation.payload.targetFolderId);
			break;
	}
}, { immediate: false });

// ----------------------------------------------------------------
// Loading overlay
// ----------------------------------------------------------------

const isLoading = ref(false);

/*
	The overlay is shown while a folder is being read, as well as when the host asks for it
	through `setLoading`. Either can be true; neither owns the flag. @see VobDataLoading.busy.
*/
/*
	── AND A RUNNING SEARCH IS DELIBERATELY NOT IN HERE ────────────────────────────────
	`searchLoading.busy` is real state and it does NOT raise this overlay. The overlay dims the
	browser and sets `pointer-events: all` to block interaction, which is right for a folder
	being read — there is nothing to interact with until it arrives — and wrong for a search,
	which happens while somebody is typing. It would strobe once per word and, in a browser
	whose search box is one of VOB's own rows, take the keyboard away mid-query.

	A search gets the thin bar above the content instead. @see `vob-search-busy`.
*/
const showLoading = computed(() => isLoading.value || dataLoading.busy.value);

// ----------------------------------------------------------------
// Column view → switch to last column path when leaving
// ----------------------------------------------------------------

watch(viewMode.viewMode, (newMode, oldMode) => {
	if (oldMode === VOB.VIEW_MODES.COLUMNS && newMode !== VOB.VIEW_MODES.COLUMNS) {
		// currentPathIds already equals the rightmost column (maintained by navigation).
		// No extra work needed — history already has the correct snapshot.
	}
});

// ----------------------------------------------------------------
// Theme → CSS custom properties
// ----------------------------------------------------------------

const THEME_VAR_MAP: Array<[keyof VobTheme, string]> = [
	['backgroundColor',                '--vob-bg'],
	['backgroundColorAlt',             '--vob-bg-alt'],
	['surfaceColor',                   '--vob-surface'],
	['surfaceColorRaised',             '--vob-surface-raised'],
	['borderColor',                    '--vob-border'],
	['textColor',                      '--vob-text'],
	['textColorMuted',                 '--vob-text-muted'],
	['textColorOnAccent',              '--vob-text-on-accent'],
	['accentColor',                    '--vob-accent'],
	['accentColorHover',               '--vob-accent-hover'],
	['selectionColor',                 '--vob-selection-bg'],
	['selectionBorderColor',           '--vob-selection-border'],
	['buttonHoverBackgroundColor',     '--vob-btn-hover-bg'],
	['buttonActiveBackgroundColor',    '--vob-btn-active-bg'],
	['scrollbarTrackColor',            '--vob-scrollbar-track'],
	['scrollbarThumbColor',            '--vob-scrollbar-thumb'],
	['rowColorEven',                   '--vob-row-even'],
	['rowColorOdd',                    '--vob-row-odd'],
	['rowColorHover',                  '--vob-row-hover'],
	['rowColorSelected',               '--vob-row-selected'],
	['fontFamily',                     '--vob-font-family'],
	['fontSize',                       '--vob-font-size'],
	['iconSize',                       '--vob-icon-size'],
	['rowHeight',                      '--vob-row-height'],
	['barHeight',                      '--vob-bar-height'],
	['borderRadius',                   '--vob-border-radius'],
	['indentWidth',                    '--vob-indent-width'],
	['iconColumnWidth',                '--vob-icon-col-width'],
	['iconColumnHeight',               '--vob-icon-col-height'],
	['columnMinWidth',                 '--vob-col-min-width'],
];

const themeClass = computed(() => {
	if (props.theme === 'light') return 'vob-theme-light';
	if (props.theme === 'dark')  return 'vob-theme-dark';
	// Custom theme object — cascade the dark preset's CSS as the
	// baseline (or the explicitly-requested `baseTheme`) so any
	// vars the user didn't override still resolve to sensible
	// values in BOTH the in-flow component AND its Teleport
	// overlays. Inline `themeVars` (style="..." on the same
	// element) takes precedence over the cascaded class, so the
	// user's custom values still win where set.
	const base = (props.theme as VobTheme | undefined)?.baseTheme;
	return base === 'light' ? 'vob-theme-light' : 'vob-theme-dark';
});

const themeVars = computed<Record<string, string>>(() => {
	const vars: Record<string, string> = {};
	if (!props.theme || typeof props.theme === 'string') return vars;

	const t = props.theme;
	for (const [key, cssVar] of THEME_VAR_MAP) {
		const val = t[key] as string | undefined;
		if (val) vars[cssVar] = val;
	}
	// Legacy rowColors support
	if (t.rowColors) {
		vars['--vob-row-even'] = t.rowColors[0];
		vars['--vob-row-odd']  = t.rowColors[1];
	}
	if (t.cssVars) Object.assign(vars, t.cssVars);
	return vars;
});

/**
 * Provides all necessary CSS variables to Teleport-based overlays (VobModal,
 * VobContextMenu) that render outside .vob-container and therefore can't
 * inherit our scoped custom properties via the DOM.
 *
 * We seed dimension tokens with safe defaults so the overlay always has
 * something to work with, then overlay user-supplied vars on top.
 */
const overlayStyle = computed<Record<string, string>>(() => ({
	/*
		`inherit` rather than a stack: these elements are portalled to the body, so inheriting
		reaches whatever the host set on `:root` — which is the only way an overlay ends up in
		the same typeface as the rows that opened it. The previous default was a per-OS stack,
		and because the app passes no `fontFamily`, the IN-container rows fell through to the
		host's face while the menus that opened over them did not. One font in the window and
		another in its own context menu, on every platform.
	*/
	'--vob-font-family':    'inherit',
	'--vob-font-size':      '13px',
	'--vob-icon-size':      '18px',
	'--vob-border-radius':  '4px',
	...themeVars.value,
}));

// Provided here (after themeClass + overlayStyle are defined) so descendants
// that teleport outside .vob-container can apply the correct theme.
provide(VOB_THEME_KEY, { themeClass, overlayStyle });

// ----------------------------------------------------------------
// Row rendering helpers
// ----------------------------------------------------------------

const DEFAULT_ROWS = [
	{ type: VOB.ROWS.NAV_BAR,      buttons: [VOB.BUTTONS.BACK, VOB.BUTTONS.FORWARD, VOB.BUTTONS.UP, VOB.SEPARATOR, VOB.BUTTONS.REFRESH] },
	{ type: VOB.ROWS.BUTTONS_BAR,  buttons: [VOB.BUTTONS.NEW_FOLDER, VOB.SEPARATOR, VOB.BUTTONS.CUT, VOB.BUTTONS.COPY, VOB.BUTTONS.PASTE, VOB.SEPARATOR, VOB.BUTTONS.RENAME, VOB.BUTTONS.DELETE], viewModeSettings: { availableViewModes: Object.values(VOB.VIEW_MODES), defaultViewMode: VOB.VIEW_MODES.DETAILS } },
	{ type: VOB.ROWS.CONTENT },
	{ type: VOB.ROWS.STATUS_BAR },
];

const activeRows = computed(() => configRef.value.rows ?? DEFAULT_ROWS);

// ----------------------------------------------------------------
// Public API (exposed via template ref)
// ----------------------------------------------------------------

function apiNavigateTo(pathOrId: string): void {
	if (pathOrId.startsWith('/')) {
		navigation.navigateToPath(pathOrId);
	} else {
		// Treat as a single ID — navigate to the path that ends at this ID.
		const item = engine.getItem(pathOrId);
		if (!item) {
			console.warn(`[VueOmniBrowser] navigateTo: item with id "${pathOrId}" not found.`);
			return;
		}
		// Build the full path from root to this item.
		const pathIds: string[] = [];
		let current: VobItem | undefined = item;
		while (current) {
			pathIds.unshift(current.id);
			current = current.parentId ? engine.getItem(current.parentId) : undefined;
		}
		navigation.navigateTo(pathIds);
	}
}

/**
 * Navigate to an explicit chain of ids, without resolving it from the registry.
 *
 * ── WHY `navigateTo` CANNOT DO THIS FOR A LAZY SOURCE ──────────────────────────────
 * It walks `parentId` upwards to build the path, which needs every ancestor to be in the
 * registry already. With a `dataLoader` they are not: nothing below the open folder has been
 * read, so jumping to `C:/Users/you/Documents` from the root finds no item and warns.
 *
 * A host browsing a filesystem DOES know the ancestry — a path contains it — so the honest
 * answer is to let it say so. `useDataLoader` then loads each folder on the way, which is
 * what makes the breadcrumb clickable and Up work from the moment you land.
 */
function apiNavigateToIds(pathIds: readonly string[]): void {
	navigation.navigateTo([...pathIds]);
}

/**
 * The two side buttons on a mouse: Back and Forward.
 *
 * ── WHY `mousedown` AND NOT `auxclick` ──────────────────────────────────────────────
 * Because the browser acts on the DOWN. By the time an `auxclick` arrives the page has
 * already navigated — in Electron that is the renderer going back out of the application —
 * so the default has to be refused on the first event or not at all. The `auxclick` handler
 * below exists only to swallow the one that follows, which would otherwise count twice.
 *
 * Buttons 3 and 4 are Back and Forward in the DOM's numbering, which is the same everywhere
 * and is NOT the same as the `buttons` bitmask. A mouse with no side buttons never sends them.
 *
 * Here rather than in the picker, because a file browser is a file browser: Greg asked for it
 * in the picker and the assets and library windows want it for the same reason.
 */
function onMouseNav(event: MouseEvent): void {
	if (event.button !== 3 && event.button !== 4) return;
	event.preventDefault();
	if (event.button === 3) navigation.back();
	else navigation.forward();
}

function onAuxClick(event: MouseEvent): void {
	if (event.button === 3 || event.button === 4) event.preventDefault();
}

const publicApi: VobApi = {
	navigateTo:  apiNavigateTo,
	navigateToIds: apiNavigateToIds,
	goToRoot:    () => navigation.goToRoot(),
	getSelection:() => selection.selectedItems.value,
	setSelection:(ids) => selection.setSelection(ids),
	/*
		With a loader, re-reading means forgetting what was read: `engine.refresh()` re-ingests
		`:data`, which a loader-driven browser does not use. Both are called, so this is right
		either way round without the caller having to know which kind of browser it has.
	*/
	openPathInput: () => pathBar.open(),
	refresh:     () => { dataLoading.invalidateAll(); dataLoading.ensure(navigation.currentFolderId.value); engine.refresh(); },
	reloadFolder:(parentId) => { dataLoading.invalidate(parentId); dataLoading.ensure(parentId); },
	setLoading:  (loading) => { isLoading.value = loading; },
	createItem:  (data, parentId?) => {
		// If the caller passed parentId as the second arg, use that.
		// Otherwise fall back to data.parentId (common in onExternalDrop callbacks
		// where the full item shape is spread as a single object).
		const resolvedParentId = parentId !== undefined
			? parentId
			: ((data as { parentId?: string | null }).parentId ?? null);
		return engine.createItem({ ...(data as Omit<VobItem, 'id'>), parentId: resolvedParentId });
	},
	deleteItems: (ids) => {
		const removed = engine.deleteItems(ids);
		selection.setSelection([...selection.selectedIds.value].filter((id) => !removed.includes(id)));
		return removed;
	},
};

defineExpose(publicApi);

// The template has multiple root nodes (container + teleported overlays + PNPDragLayer),
// so Vue cannot auto-inherit attrs like class/style. We disable auto-inherit and
// forward $attrs onto the real root element manually.
defineOptions({ inheritAttrs: false });
</script>

<template>
	<div
		ref="containerEl"
		v-bind="$attrs"
		class="vob-container"
		:class="[themeClass]"
		:style="themeVars"
		data-vob
		@mousedown="onMouseNav"
		@auxclick="onAuxClick"
	>
		<!--
			A folder that could not be read, said once and across every view.

			Here rather than in each of the four content views, which each have their own
			"this folder is empty" — and an unreadable folder is not an empty one. What is
			BELOW this bar may also be stale: a failed re-read leaves the last good listing in
			place, which is better than blanking the view and is only honest if it says so.
		-->
		<div v-if="dataLoading.failure.value" class="vob-load-error" role="alert">
			<span class="vob-load-error-text">{{ dataLoading.failure.value }}</span>
			<button type="button" class="vob-load-error-retry" @click="publicApi.refresh()">{{ t('Retry') }}</button>
		</div>

		<!--
			A deep search the host could not answer, and the same bar WITHOUT a Retry.

			`refresh()` re-reads folder listings, which is not what a failed search needs and
			would quietly throw away the results of the last one that worked. The retry for a
			search is typing, which the user is already doing — so offering a button that does
			the wrong thing is worse than offering none.
		-->
		<div v-else-if="searchLoading.failure.value" class="vob-load-error" role="alert">
			<span class="vob-load-error-text">{{ searchLoading.failure.value }}</span>
		</div>

		<!--
			And that a search is RUNNING, which the loading overlay deliberately does not say.

			A thin line rather than a dimmed browser: the rows under it are the matches found so
			far and are worth reading while the rest arrive, and the person is still typing.
			@see showLoading, where the overlay's reason for not covering this is argued.
		-->
		<div v-if="searchLoading.busy.value" class="vob-search-busy" aria-live="polite">
			{{ t('Searching…') }}
		</div>

		<!--
			── AND THAT A DEEP SEARCH FOUND MORE THAN A VIEW CAN DRAW ──────────────────────
			The cap is not a thing to hide. A list that silently stops at 300 of 11,192 is a
			list that has lied to somebody about what is in their library — and the count is
			also the only thing that tells them a narrower query is worth typing. @see
			VobConfig.searchLimit for why there is a cap at all, which is that no view here
			virtualises and eleven thousand rows is four seconds of DOM.
		-->
		<!--
			ONE message, not a sentence assembled round its holes. It used to be three pieces of
			markup either side of two interpolations with a conditional `at least ` between
			them — which a translator cannot reorder and most languages need to, and which made
			the word `at least` a separate string with no sentence around it. Two messages
			because the two cases differ by a clause, and a clause is not a placeholder.
		-->
		<div v-else-if="visible.capped.value" class="vob-search-busy" aria-live="polite">
			{{ searchLoading.partial.value
				? t('Showing the first {shown} of at least {total} matches — narrow the search '
					+ 'to see fewer.', { shown: visible.items.value.length, total: visible.total.value })
				: t('Showing the first {shown} of {total} matches — narrow the search to see '
					+ 'fewer.', { shown: visible.items.value.length, total: visible.total.value }) }}
		</div>

		<!--
			── AND THE CASE WHERE NOTHING WAS CAPPED BUT THE HOST STOPPED ANYWAY ───────────
			A bounded walk can come back with forty matches and still not be finished — it ran
			out of time, or of depth. Thirty rows and no strip would read as "those are all the
			kicks you have", which is the one thing it is not.
		-->
		<div v-else-if="searchLoading.partial.value" class="vob-search-busy" aria-live="polite">
			{{ t('{total} matches so far — the search stopped before the end.',
				{ total: visible.total.value }) }}
		</div>

		<!-- Dynamic row layout from config.rows -->
		<template v-for="(row, i) in activeRows" :key="i">
			<NavBar
				v-if="row.type === 'nav-bar'"
				:row="(row as any)"
			/>
			<ButtonsBar
				v-else-if="row.type === 'buttons-bar'"
				:row="(row as any)"
			/>
			<ContentArea
				v-else-if="row.type === 'content'"
			/>
			<StatusBar
				v-else-if="row.type === 'status-bar'"
				:row="(row as any)"
			/>
			<CustomBar
				v-else-if="row.type === 'custom-bar'"
				:row="(row as any)"
			/>
		</template>

		<!-- Global loading overlay -->
		<Transition name="vob-fade">
			<div v-if="showLoading" class="vob-loading-overlay" aria-busy="true" :aria-label="t('Loading')">
				<div class="vob-spinner" />
			</div>
		</Transition>
	</div>

	<!-- Teleport-based overlays — rendered outside .vob-container but themed via inject -->
	<VobModal />
	<VobContextMenu />
	<!-- PNPDragLayer teleports all drag ghosts to <body>. -->
	<!-- Only rendered when vue-pick-n-plop is installed (peer dep). -->
	<component :is="pnpDragLayer" v-if="pnpDragLayer" :z-index="9500" />
</template>

<style scoped>
.vob-fade-enter-active,
.vob-fade-leave-active {
	transition: opacity 0.15s;
}

.vob-fade-enter-from,
.vob-fade-leave-to {
	opacity: 0;
}

/*
	Themed from the container's own variables rather than hard-coded, so a host that restyles
	the browser does not get one strip in somebody else's palette. @see VOB_THEME_KEY.
*/
.vob-load-error {
	flex: none;
	display: flex; align-items: center; gap: 8px;
	padding: 5px 8px;
	background: var(--vob-danger-bg, rgba(190, 60, 60, 0.18));
	color: var(--vob-danger-fg, #e8a0a0);
	font-size: 11px;
	border-bottom: 1px solid var(--vob-border, rgba(255, 255, 255, 0.08));
}
.vob-load-error-text { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.vob-load-error-retry {
	flex: none;
	background: transparent;
	border: 1px solid currentColor; border-radius: 3px;
	color: inherit; font: inherit;
	padding: 1px 8px; cursor: pointer;
}
.vob-load-error-retry:hover { background: rgba(255, 255, 255, 0.08); }

/*
	The same strip, muted: a search in progress is not a problem, and the rows below it are
	real results rather than a stale listing. Same metrics as the error bar so the content does
	not shift by a different amount depending on which one is up.
*/
.vob-search-busy {
	flex: none;
	padding: 5px 8px;
	color: var(--vob-text-muted, rgba(255, 255, 255, 0.5));
	font-size: 11px;
	border-bottom: 1px solid var(--vob-border, rgba(255, 255, 255, 0.08));
}
</style>
