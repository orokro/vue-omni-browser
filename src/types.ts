/**
 * @file types.ts
 * @description All public-facing and internal TypeScript interfaces for VueOmniBrowser.
 * Import these alongside VOB when consuming or configuring the library.
 */

import type { Component, Ref } from 'vue';

// ================================================================
// Icon Spec
// ================================================================

/**
 * Describes an icon.
 * - `string` → treated as a Material Icons ligature slug (e.g. `'folder'`), OR a URL
 *   path if it starts with `/`, `./`, `../`, or `http`.
 * - `Component` → mounted directly via `<component :is="..." />`.
 */
export type VobIconSpec = string | Component;

// ================================================================
// Internal Item (the normalised, always-flat registry model)
// ================================================================

/**
 * The canonical, flat representation of every item in the registry.
 * This is what all composables and components work with internally.
 */
export interface VobItem {
	/** Unique identifier — required on all items. */
	id: string;
	/** References a slug in VobDataSpec.types. */
	type: string;
	/** Display name. Must be unique among siblings when allowDuplicateNames is false. */
	name: string;
	/** `null` for root-level items. */
	parentId: string | null;
	/** When true, hidden by default unless config.showHidden is enabled. */
	hidden?: boolean;

	/**
	 * This item's own icon, overriding the one its type defines.
	 *
	 * ── THE SOCKET A LIVE THUMBNAIL PLUGS INTO ──────────────────────────────────────
	 * Icons used to be per TYPE only, which is right for "every folder looks like a folder"
	 * and useless for the case a file browser actually wants: a picture OF THIS FILE. A wave
	 * showing its own peaks, a palette showing its own colours, a `.psd` showing the icon the
	 * operating system gives it — all three are per item and none of them were expressible.
	 *
	 * A `Component` here is handed the item as a prop, so one component draws a different
	 * picture per row. @see VobIcon, which mounts it.
	 */
	icon?: VobIconSpec;

	// ----------------------------------------------------------------
	// Read-only flags
	// ----------------------------------------------------------------
	//
	// Hosts can mark individual items as protected against specific
	// mutations. The engine enforces these flags at every mutation
	// entry point — so even if a context-menu action somehow fires
	// against a protected item, the engine refuses to mutate. UI
	// layers should also surface the flags (e.g. dim the Delete
	// menu entry) so the user understands why an action's a no-op.

	/**
	 * When true, the item cannot be deleted. `engine.deleteItems`
	 * silently skips ids whose item has this flag, including any
	 * cascaded descendant deletes that would have removed it.
	 *
	 * Typical use: protected named buckets in a virtual filesystem
	 * (e.g. `assets://shaders/`) that the host owns and the user
	 * shouldn't be able to remove.
	 */
	noDelete?: boolean;

	/**
	 * When true, the item's `name` cannot be changed. `engine.updateItem`
	 * silently strips a `name` field from the patch when this flag is
	 * set. Other fields can still be updated — useful for things that
	 * are locked structurally but whose other metadata is editable.
	 */
	noRename?: boolean;

	/**
	 * When true, drops onto this item are rejected by `dragDrop`'s
	 * dropzone validators. Use for "leaf-only" containers that
	 * shouldn't accept new children, or for fully-locked folders.
	 */
	noDrop?: boolean;

	/** Any additional user-defined metadata (size, createdAt, etc.). */
	[key: string]: unknown;
}

// ================================================================
// User-Provided Item Shapes (before ingestion)
// ================================================================

/**
 * Item shape when data is provided in hierarchical mode.
 * The `id` field is required; the `children` array is optional.
 */
export interface VobHierarchicalItemInput {
	id: string;
	type: string;
	name: string;
	hidden?: boolean;
	children?: VobHierarchicalItemInput[];
	[key: string]: unknown;
}

/**
 * Item shape when data is provided in flat mode.
 * Every item must have both `id` and `parentId`.
 */
export interface VobFlatItemInput {
	id: string;
	type: string;
	name: string;
	parentId: string | null;
	hidden?: boolean;
	[key: string]: unknown;
}

/** Union of both input shapes — used for the :data prop. */
export type VobItemInput = VobHierarchicalItemInput | VobFlatItemInput;

// ================================================================
// DataSpec
// ================================================================

/**
 * Defines a computed or aliased metadata column.
 * Used in the details view to render derived values or custom column labels.
 */
export interface VobMetaKeyDefinition {
	/** The key on the VobItem to read (optional if get() is provided). */
	key?: string;
	/** Column header label shown in the details view. */
	columnName: string;
	/** Returns the display value for this column given an item. */
	get: (item: VobItem) => unknown;
}

/**
 * Context-menu override attached to a specific type.
 * Items are appended to the global context menu unless `override` is true.
 */
export interface VobTypeContextMenu {
	enabled?: boolean;
	items: VobMenuEntry[];
	/** If true, completely replaces the global context menu for this type. */
	override?: boolean;
}

/**
 * Defines a single item type recognised by the browser.
 * Every item in the data references one of these slugs via its `type` field.
 */
export interface VobTypeDefinition {
	/** Unique identifier string. Referenced by VobItem.type. */
	slug: string;
	/** Human-readable label for this type (used in filters, tooltips, etc.). */
	label?: string;
	/** Icon shown next to items of this type. */
	icon?: VobIconSpec;
	/**
	 * When true, the tree view renders an expand toggle for items of this type.
	 * Also used as an optimisation hint — if false, children are never fetched.
	 */
	hasChildren?: boolean;
	/**
	 * Metadata columns available for items of this type.
	 * Strings reference top-level keys on VobItem; objects allow custom labels and getters.
	 */
	metaKeys?: Array<string | VobMetaKeyDefinition>;
	/** Type-specific context menu configuration. */
	contextMenu?: VobTypeContextMenu;
	/** Drag-and-drop key emitted when dragging items of this type. */
	drag?: { key: string };
	/** Keys this type accepts as drop targets (i.e. what can be dropped into it). */
	drop?: { accepts: string[] };
}

/**
 * The data specification object passed as the :data-spec prop.
 * Defines the vocabulary of types that can appear in the hierarchy.
 */
export interface VobDataSpec {
	types: VobTypeDefinition[];
}

// ================================================================
// Menus, Buttons & Separators
// ================================================================

/** Renders as a visual divider line. Use VOB.SEPARATOR for convenience. */
export interface VobSeparator {
	type: 'separator';
}

/**
 * Defines a custom button or menu item by specification.
 * Either `onClick` (for simple actions) or `component` (for full custom UI) must be provided.
 */
export interface VobItemSpec {
	name?: string;
	toolTipText?: string;
	icon?: VobIconSpec;
	/** Called when the item is activated (clicked, keyboard shortcut, etc.). */
	onClick?: (ctx: VobActionContext) => void;
	/** Mounted in place of the default rendering when present. */
	component?: Component;
	/** When true, the item is rendered but non-interactive. */
	disabled?: boolean;
}

/**
 * A menu/button entry is one of:
 * - A VOB.ACTIONS.* or VOB.BUTTONS.* string for built-in items
 * - A VobItemSpec for custom spec-defined items
 * - A VobSeparator (use VOB.SEPARATOR)
 * - A raw Component for fully custom rendering
 */
export type VobMenuEntry = string | VobItemSpec | VobSeparator | Component;

// ================================================================
// Context Menu Config
// ================================================================

export interface VobContextMenuConfig {
	enabled?: boolean;

	/**
	 * Entries shown when the user right-clicks an ITEM. Replaces the built-in
	 * Open / Rename / Copy / Cut / Paste / Delete list.
	 */
	menuItems?: VobMenuEntry[];

	/**
	 * Entries shown when the user right-clicks the EMPTY AREA of a folder.
	 *
	 * Without this the background menu was hard-coded — New Folder / Select All / Paste,
	 * each enabled or greyed purely by `readOnly` and the clipboard — so a host that
	 * configured `menuItems` still got the built-in trio on a background click, and a host
	 * in `readOnly` mode got three greyed rows it could not replace.
	 *
	 * That matters because `readOnly` is one switch for every mutation. A host that wants
	 * "creating is fine, renaming and deleting are not" cannot say so with it, and before
	 * this there was no way to re-enable just the one. Supplying entries here hands the
	 * decision to the host, which is where it belongs: the browser does not know which of
	 * its mutations the host has implemented.
	 *
	 * Resolved exactly like `menuItems`, so built-in action strings, separators and
	 * `VobItemSpec` objects all work. Omit it for the built-in trio.
	 */
	backgroundMenuItems?: VobMenuEntry[];
}

// ================================================================
// Keyboard Shortcuts
// ================================================================

export interface VobKeyboardShortcut {
	/** Key names as reported by KeyboardEvent.key (e.g. 'Delete', 'F2', 'Enter'). */
	keys: string[];
	/** A VOB.ACTIONS.* string to invoke a built-in action. */
	action?: string;
	/** Custom handler, used when `action` is not provided. */
	onPress?: (ctx: VobActionContext) => void;
}

// ================================================================
// Row Definitions
// ================================================================

/** Settings for the view-mode picker in ButtonsBar. */
export interface VobViewModeSettings {
	availableViewModes?: string[];
	defaultViewMode?: string;
}

/** Settings for the zoom slider in ButtonsBar. */
export interface VobZoomSettings {
	minZoom?: number;
	maxZoom?: number;
	defaultZoom?: number;
}

/** Settings for the type filter picker in ButtonsBar. */
export interface VobFilterSettings {
	/** Type slugs (or custom labels) offered as filter options. */
	availableFilters?: string[];
	defaultFilter?: string | null;
}

export interface VobNavBarRow {
	type: 'nav-bar';
	/** CSS height string (default: '40px'). */
	height?: string;
	buttons?: VobMenuEntry[];
	/**
	 * When true, the magnifier-icon search toggle on the right side of
	 * the bar is hidden. The search functionality itself is unaffected
	 * — it can still be driven externally via the `searchQuery` prop
	 * on `<VueOmniBrowser>` (typically wired to a host-side search
	 * input that lives in the panel's own header). Useful when the
	 * host wants its own Blender-style search UI and just needs the
	 * built-in chrome out of the way.
	 */
	hideSearch?: boolean;
}

export interface VobButtonsBarRow {
	type: 'buttons-bar';
	height?: string;
	buttons?: VobMenuEntry[];
	viewModeSettings?: VobViewModeSettings;
	zoomSettings?: VobZoomSettings;
	filterSettings?: VobFilterSettings;
}

export interface VobContentRow {
	type: 'content';
	// Content area has no fixed height — it fills all remaining space.
}

export interface VobStatusBarRow {
	type: 'status-bar';
	height?: string;
	/** Returns the string displayed in the left portion of the status bar. */
	statusProvider?: (ctx: VobStatusContext) => string;
}

export interface VobCustomBarRow {
	type: 'custom-bar';
	height?: string;
	/** The Vue component to mount inside this bar. */
	component: Component;
}

export type VobRowDefinition =
	| VobNavBarRow
	| VobButtonsBarRow
	| VobContentRow
	| VobStatusBarRow
	| VobCustomBarRow;

// ================================================================
// Modal Callbacks
// ================================================================

export interface VobModals {
	/**
	 * Called when the browser has something to tell the user and nothing to ask.
	 * Resolve when it has been seen. Defaults to the built-in VobModal component.
	 */
	alert?: (message: string) => Promise<void>;
	/**
	 * Called when the browser needs user confirmation (e.g. before delete).
	 * Resolve with true to proceed, false to cancel.
	 * Defaults to the built-in VobModal component.
	 */
	confirm?: (message: string) => Promise<boolean>;
	/**
	 * Called when the browser needs text input from the user (e.g. naming conflicts during paste).
	 * Resolve with the entered string, or null to cancel.
	 * Defaults to the built-in VobModal component.
	 */
	prompt?: (message: string, defaultValue?: string) => Promise<string | null>;
}

// ================================================================
// Path handlers
// ================================================================

/**
 * Where a resolved path leads: the chain of ids from root to the destination folder, and
 * optionally one id to select on arrival.
 *
 * `pathIds` is what `navigateToIds` takes — every level, not just the leaf, because a browser
 * handed one entry believes that folder is the root and draws a breadcrumb with a hole in it.
 *
 * `selectId` is for a path that named a FILE. Copying a file's path and pasting it is usually
 * a question about that file, so the useful answer is its folder with it highlighted rather
 * than its folder and a shrug. It may name a row that does not exist yet — a lazy source has
 * not read the folder at the moment the jump is made — which is why selection is by id and
 * applied as given; the row highlights when it arrives.
 */
export interface VobPathTarget {
	/** Ordered ids, root first. Empty means the root itself. */
	pathIds: string[];
	/** An id to select once the destination is open, or null for none. */
	selectId?: string | null;
}

/**
 * The nav bar's path input, as something outside it can open.
 *
 * ── WHY A REQUEST COUNTER AND NOT A TEMPLATE REF ────────────────────────────────────
 * The rows are a `v-for` over `config.rows`, so the nav bar may be at any index or absent
 * altogether, and a ref into that list is a thing that breaks when somebody reorders their
 * rows. A counter the bar watches works wherever the bar is and harmlessly when there is
 * none — which is the same shape `VobInlineRenameState` uses to put a row into edit mode.
 */
export interface VobPathBarState {
	/** Bumped once per request. The nav bar watches it; nothing reads the number. */
	openRequest: Readonly<Ref<number>>;
	/** Open the path input, focused, with the current path selected. */
	open: () => void;
}

/**
 * Translates a path string this browser could not parse into somewhere it can go.
 *
 * Returns null for a string it does not recognise, which is not a failure — the next handler
 * is tried, and if none claims it the browser stays where it is. @see VobConfig.pathHandlers.
 */
export type VobPathHandler = (input: string) => VobPathTarget | null;

// ================================================================
// Main Config
// ================================================================

/**
 * The primary configuration object passed as the :config prop.
 */
/**
 * What a `searchLoader` may answer with, when a bare array would overstate it.
 *
 * ── A BOUNDED SEARCH HAS A BOUNDED ANSWER, AND THE BROWSER CANNOT TELL ──────────────
 * The browser counts what it was handed and reports it: *"Showing the first 300 of 2000
 * matches."* That is true of a registry walk, which saw everything. It is a lie about a host
 * that stopped at two thousand because the user typed `a` at a drive root — there may be
 * fifty thousand, and the number on screen is the cap it hit, presented as a fact about their
 * disk.
 *
 * So the host says which it is, and the browser says "of at least 2000" instead. One boolean,
 * because every reason a walk stops early — a count, a clock, a depth, a search superseded —
 * means the same single thing to a reader.
 */
export interface VobSearchReply {
	/** The rows, same contract as the bare array. @see VobConfig.searchLoader. */
	items: VobFlatItemInput[];
	/** True when a cap stopped the search, making the count a floor rather than a total. */
	partial?: boolean;
}

export interface VobConfig {
	/** Allow multiple items to be selected simultaneously. Default: true. */
	multiSelect?: boolean;
	/** Disables all write operations (delete, rename, copy, paste, drag-drop). Default: false. */
	readOnly?: boolean;

	/**
	 * Whether copy, cut and paste are offered at all. Default: true.
	 *
	 * `readOnly` is one switch over every mutation, and a host that has implemented some of
	 * them and not others cannot say so with it. This is the first of those distinctions to
	 * need a name, because for some data sets a copy is not a slow operation or an
	 * unimplemented one — it is meaningless. A content-addressed store is the example: an item
	 * IS its bytes, so "the same file twice" is one item that cannot be in two places, and a
	 * paste would produce a row the host can never confirm.
	 *
	 * With this false the entries and their keystrokes are gone rather than greyed, since a
	 * permanently disabled Copy is a menu row that only ever teaches the user it is dead.
	 * Moving — drag, and cut-paste's move half — is unaffected. @see backgroundMenuItems for
	 * the same argument about the background menu.
	 */
	clipboard?: boolean;

	/**
	 * Whether this browser listens for keys at all. Default true.
	 *
	 * ── WHY A HOST WOULD TURN IT OFF ────────────────────────────────────────────────
	 * Because an application with its own keyboard system ends up fighting this one. The
	 * listener here is on `document` and guards with "is focus inside my container" — which
	 * answers TRUE when `activeElement` is `document.body`, and nothing is focused most of the
	 * time. So a `ctrl`+`c` pressed anywhere in a host application can reach this browser and
	 * copy a file the user was not looking at.
	 *
	 * It is also the only way a host's shortcuts can be remappable: a user who rebinds Delete
	 * in the application's settings would still find the browser's own Delete firing
	 * underneath, because that one is not in the application's table.
	 *
	 * With this false, nothing here binds anything. The host drives the browser through the
	 * exposed `VobApi` and the `vob:rename-selected` event — everything the built-in keys did
	 * is reachable from outside. @see backgroundMenuItems and `clipboard` for the same argument
	 * about menus and the clipboard: `readOnly` is one switch, and a host that owns a behaviour
	 * needs to be able to say so.
	 */
	keyboard?: boolean;

	/**
	 * Whether this browser should be taking keys *right now*. Default: always.
	 *
	 * ── `keyboard` IS ALL OR NOTHING, AND THAT WAS THE ONLY SETTING ─────────────────
	 * The note above describes the hazard exactly — a `document` listener that guards with "is
	 * focus inside my container" answers TRUE when `activeElement` is `document.body`, which it
	 * is most of the time — and then offers one way out: turn the keyboard off entirely and
	 * drive the browser from outside.
	 *
	 * That is too blunt for a host that wants the NAVIGATION and owns the verbs. Noodle is
	 * exactly that: arrows, page keys and type-ahead are this library's and are good, while
	 * rename, delete and new-folder are in the application's own remappable table. With the
	 * only switch being all-or-nothing, it kept the navigation and got the hazard with it —
	 * Greg: *"things like page-up/down and arrow keys are captured by VOB even when mouse /
	 * context is the editor (or another window)."*
	 *
	 * Measured before it was believed: with the pointer over the track editor and the editor
	 * holding the keyboard, ArrowDown moved the file browser's selection from one folder to the
	 * next.
	 *
	 * So this is the middle setting. The host answers, per keypress, whether this browser is
	 * the one the user is working in — which only the host can know, because focus is an
	 * application-wide question and a library cannot see the other windows.
	 *
	 * Checked inside the handler rather than by attaching and detaching the listener, which is
	 * the opposite of what `keyboard` does and deliberately so: that one is a standing decision
	 * about whether this library is in the room at all, and this one is a question whose answer
	 * changes as the pointer moves.
	 */
	keyboardActive?: () => boolean;

	/**
	 * How long the type-ahead buffer survives without a keystroke, in milliseconds.
	 *
	 * Typing `s` then `o` quickly means "so"; typing them slowly means two searches, and this
	 * is where the line between quickly and slowly sits. Defaults to `TYPE_AHEAD_MS` (850),
	 * which is a judgement about typing speed rather than a measurement — hence a knob. A host
	 * whose users are slower, or whose lists are long enough that spelling matters, can move
	 * it. @see typeAhead.ts.
	 */
	typeAheadMs?: number;

	/**
	 * Offer New Folder even in a `readOnly` browser.
	 *
	 * ── BECAUSE A SAVE DIALOG IS READ-ONLY AND STILL MAKES FOLDERS ──────────────────
	 * `readOnly` is one switch over renaming, deleting, pasting and creating, which is right
	 * for a browser that is showing you something and wrong for the one case every operating
	 * system ships: a file picker, where you may not touch what is there but may certainly
	 * make somewhere new to put what you are saving.
	 *
	 * So this is not "readOnly but not really" — it is the one creation gesture that is safe
	 * when nothing else is, because it adds rather than changes. Defaults to the inverse of
	 * `readOnly`, so a browser that never set either behaves exactly as before.
	 *
	 * The folder still has to be MADE by somebody: in controlled mode that is `onCreate`, the
	 * same as always. @see onCreate.
	 */
	allowNewFolder?: boolean;
	/** Show items with `hidden: true`. Default: false. */
	showHidden?: boolean;
	/** Additional filter applied after `showHidden`. Return false to hide an item. */
	itemFilter?: (item: VobItem) => boolean;
	/** Controls how :data is interpreted. Default: 'hierarchical'. */
	dataMode?: 'flat' | 'hierarchical';
	/**
	 * Allows siblings to share names. When enabled:
	 * - The path input in NavBar is replaced with a breadcrumb-only display.
	 * - Path-based calls to navigateTo() emit a warning and no-op.
	 * Document this clearly for users.
	 */
	allowDuplicateNames?: boolean;
	/**
	 * Translators for path strings this browser's own parser cannot read. Tried in order,
	 * after it, and only if it fails.
	 *
	 * ── WHY A CONSUMER HAS TO BE ABLE TO DO THIS ────────────────────────────────────
	 * The path bar resolves a `/`-delimited path by matching each segment's NAME in the
	 * registry, which is the right default and answers exactly one shape of question. It
	 * cannot answer two others:
	 *
	 *   - A path in the host platform's own spelling. `C:\Users\you\Documents` is what a
	 *     person has on their clipboard, and nothing about a general-purpose browser can know
	 *     whether a backslash is a separator or a legal character in a name.
	 *   - A path into a LAZY source. With a `dataLoader` the registry holds only what has been
	 *     opened, so a folder nobody has visited has no name to match and no id to find — even
	 *     when the path is written in this browser's own form.
	 *
	 * A host knows both. It set the schemes up, it knows what platform it is on, and a path
	 * contains its own ancestry — so the honest division is that this library parses what it
	 * can and asks the consumer about the rest.
	 *
	 * A handler answers with IDS rather than with a path string, because ids are what
	 * navigation consumes: handing back a string would only send it through the name matching
	 * that just failed. @see VobPathTarget, and `navigateToPath`, which is the one caller.
	 *
	 * The floor is unchanged: own parser, then each handler, then nothing happens.
	 */
	pathHandlers?: readonly VobPathHandler[];
	/** Enables Material Icons font. When true, icon string slugs are rendered as ligatures. */
	enableMaterialIcons?: boolean;
	/**
	 * A non-navigable label rendered before the root breadcrumb in a muted colour.
	 * Useful for showing a display alias for the root (e.g. '%AppData%').
	 */
	virtualRoot?: string | { label: string; icon?: VobIconSpec };
	/**
	 * What to call a folder on the path that has not been listed yet.
	 *
	 * The breadcrumb and the path string name each folder from the registry, and with a
	 * `dataLoader` the folders ABOVE a deep jump are not in it until their listings land. The
	 * fallback is the id itself, which for a consumer whose ids are urls reads as a trail of
	 * `system://C%3A/Users/…` — a path that looks broken for exactly as long as the disk takes
	 * to answer, which on a slow machine is long enough to be reported as a bug.
	 *
	 * The browser cannot do better on its own, because an id is opaque to it: it may be a url,
	 * a path, a database key. The consumer knows what its ids are, so it is asked. Used only
	 * while the registry has no item for the id; the listing's own name wins the moment it
	 * arrives.
	 *
	 * @example
	 * labelOfId: (id) => decodeURIComponent(id.split('/').filter(Boolean).at(-1) ?? id)
	 */
	labelOfId?: (id: string) => string;
	/**
	 * Fetch one folder's children, for a source that cannot be walked up front.
	 *
	 * Called with the folder's ITEM ID, and with `''` for the roots. Return that folder's
	 * direct children only — their own children are fetched when they are opened.
	 *
	 * ── SETTING THIS CHANGES WHERE THE REGISTRY COMES FROM ─────────────────────
	 * With a loader, `:data` is ignored entirely and the browser's contents are whatever has
	 * been loaded so far: each reply replaces one folder's children and leaves the rest
	 * alone. Without one, `:data` is the whole dataset and is re-ingested when it changes.
	 * Two sources for one registry would race on every navigation, so it is one or the other.
	 *
	 * A folder is loaded once and cached. `api.refresh()` forgets every listing and re-reads
	 * the open one, which is the only thing that re-lists a folder already visited.
	 *
	 * Rejecting is fine and is reported rather than thrown: the message is shown, and the
	 * folder is NOT marked loaded, so `refresh()` retries it.
	 *
	 * @example
	 * dataLoader: async (id) => (await bridge.list(id || 'roots')).map(toVobItem)
	 */
	dataLoader?: (path: string) => Promise<VobFlatItemInput[]>;
	/**
	 * Answer a deep search yourself, for a source this browser cannot walk.
	 *
	 * ── WHAT IT IS FOR, AND WHY `recursiveSearch` ALONE IS NOT ENOUGH ───────────
	 * `recursiveSearch` searches the folder you are in and everything beneath it, by walking
	 * the registry. With `:data` that is the whole dataset and the answer is complete. With a
	 * `dataLoader` the registry holds only the folders somebody has opened, so the same walk
	 * quietly means *"the parts of your disk you have looked at this session"* — a scope
	 * almost nobody means and no label can explain.
	 *
	 * Set this and a deep search asks YOU instead. A host browsing a filesystem can walk it;
	 * a host in front of a server can ask the server. Both are things this library cannot do.
	 *
	 * ── CALLED PER KEYSTROKE, AND THAT SHAPES THE WHOLE SIGNATURE ───────────────
	 * It is debounced, only the newest reply is used, and `signal` aborts when the user types
	 * again, clears the box, turns the toggle off or walks to another folder. Honouring it is
	 * optional — an overtaken reply is dropped either way — but it is the difference between
	 * cancelling a disk walk and leaving four of them running.
	 *
	 * ── RETURN A CONNECTED SUBTREE, NOT JUST THE MATCHES ────────────────────────
	 * The reply is grafted into the registry, which is parent-linked and has no paths in it:
	 * an item whose `parentId` is not there is attached to nothing. It cannot be reached by
	 * the walk, drawn in a view, or captioned with the folder it came out of. So return the
	 * matches **and the folders between them and `parentId`** — which a host that just walked
	 * them already has in hand. Arrivals that are still orphans are reported with a
	 * `console.warn` rather than silently dropped, because the symptom otherwise is an empty
	 * result that looks like "nothing matched".
	 *
	 * Nothing is removed by a graft. A search is new information about what exists, not a
	 * listing that says what no longer does — @see `mergeChildren` for the other rule.
	 *
	 * ── AND SAY SO WHEN THE ANSWER IS A FLOOR ───────────────────────────────────────
	 * Resolve with a bare array, or with `{ items, partial }`. A host searching something it
	 * cannot search exhaustively — a disk, under time and count caps — sets `partial`, and the
	 * browser then says "of at least N" rather than claiming a total it was never given.
	 * @see VobSearchReply.
	 *
	 * @param query    what the user typed, already trimmed and known non-empty
	 * @param parentId the folder to search under; `''` for the roots, as `dataLoader` has it
	 * @param signal   aborted when this request stops being the current one
	 * @example
	 * searchLoader: (q, under, signal) => bridge.search(under || 'roots', q, signal)
	 */
	searchLoader?: (
		query: string, parentId: string, signal: AbortSignal,
	) => Promise<VobFlatItemInput[] | VobSearchReply>;
	/**
	 * The most rows a DEEP search will draw. Default 300; zero or less means no cap.
	 *
	 * ── IT EXISTS BECAUSE THE VIEWS DO NOT VIRTUALISE ───────────────────────────────
	 * Not a taste setting, and not a cheap guess at one. A recursive search is the first thing
	 * in this browser that can put a whole dataset into a folder that holds none of it, and
	 * every view renders every row it is given. On a registry of 11,440 items, turning a
	 * recursive search on blocked the main thread for **5,045ms** — and when only the number
	 * of matches was varied, at the same registry size and the same walking and filtering,
	 * 1 match cost 63ms, 1,111 cost 310ms and 11,192 cost 4,325ms. About 0.38ms per row of
	 * DOM, which no amount of faster searching touches.
	 *
	 * So the cap is the lever, and it costs the user nothing real: a search that matches
	 * eleven thousand files has not answered anything. The browser says how many it found and
	 * that there are more, which is the information a narrower query is made from.
	 *
	 * ── AND IT IS NOW THE OTHER THREE VIEWS THAT NEED IT ────────────────────────────
	 * `ListView` virtualises — it renders the rows on screen and nothing else — so for the
	 * list this cap barely registers: measured over 11,192 matches, capped at 300 and
	 * uncapped are the same screenful of DOM and 159ms against 196ms.
	 *
	 * `IconView`, `ColumnView` and `TreeView` still render everything they are given. Which
	 * is why the default has NOT gone up: the list would be fine and one click on the view
	 * switcher would freeze with eleven thousand matches in hand. @see useVirtualRows, and
	 * `virtual.mjs`, which asserts exactly that.
	 *
	 * Raise it, or switch it off with 0, for a dataset small enough that the whole result is
	 * worth drawing in any view. @see useVisibleItems, where the measurement is recorded.
	 */
	searchLimit?: number;
	/** Default context menu shown on right-click. Can be overridden per-type in dataSpec. */
	contextMenu?: VobContextMenuConfig;
	/** Keyboard shortcut bindings. */
	keyboardShortcuts?: VobKeyboardShortcut[];
	/**
	 * Ordered list of rows that compose the browser layout.
	 * Must include exactly one { type: 'content' } entry.
	 */
	rows?: VobRowDefinition[];
	/** Override the built-in modal dialogs with custom implementations. */
	modals?: VobModals;

	/**
	 * Called when the user "opens" an item — by double-clicking it, pressing Enter
	 * with it selected, or choosing Open from the context menu.
	 *
	 * For container types (`hasChildren: true`) the browser navigates into the item
	 * first, then calls this callback (if provided). For leaf items the browser does
	 * nothing itself — the callback is the sole handler.
	 *
	 * Typical uses:
	 * - Preview a file in a side panel.
	 * - Follow a shortcut: read `item.meta.targetPath` and call `api.navigateTo(...)`.
	 * - Open an item in an external editor.
	 *
	 * @param item - The item that was opened.
	 * @param api  - The public VueOmniBrowser API, giving access to navigation etc.
	 */
	onOpen?: (item: VobItem, api: VobApi) => void;

	// ── Drag-and-drop integration ─────────────────────────────────────────────

	/**
	 * Groups this instance with other VueOmniBrowser instances that share the
	 * same underlying data.
	 *
	 * When an item is dragged from an instance with the **same** `dataSourceKey`,
	 * the browser treats it as an internal drag and performs a move operation
	 * (or calls `onMove` if provided).
	 *
	 * When the keys differ — or either side has no key — the drop is treated as
	 * foreign and routed to `onExternalDrop`.
	 *
	 * @example
	 * // Two browsers sharing a project folder:
	 * config: { dataSourceKey: 'project-fs', ... }
	 */
	dataSourceKey?: string;

	/**
	 * Additional PNP drag keys accepted by this browser's drop zones, beyond the
	 * built-in VOB keys (`vob:item`, `vob:folder`, `vob:external`).
	 *
	 * Use this when you want to accept drags from non-VOB sources (custom PNP
	 * draggables, ThreeJS scene outliners, colour pickers, etc.).  All such drops
	 * are routed to `onExternalDrop` — the browser never tries to auto-handle them.
	 *
	 * @example
	 * dropKeys: ['threejs:mesh', 'threejs:material', 'threejs:texture']
	 */
	dropKeys?: string[];

	/**
	 * Called when an item from a **foreign** source is dropped onto this browser.
	 *
	 * "Foreign" means any of:
	 * - A different `dataSourceKey` (independent file browser, different data set).
	 * - No `dataSourceKey` on either side (two unrelated instances).
	 * - A non-VOB PNP draggable (templates palette, ThreeJS outliner, colour picker, …).
	 *
	 * The browser makes **no internal state change** when this hook is provided —
	 * the callback is solely responsible for deciding what happens.  Call
	 * `api.createItem(...)` to add an item, `api.navigateTo(...)` to change the
	 * view, perform an async disk write, open a dialog — whatever your app needs.
	 *
	 * @param dragCtx  Raw PNP drag context.  Cast to the expected shape:
	 *                 - `VobDragContext` when the drag comes from another VOB instance.
	 *                 - `VobExternalDropContext` when using the templates pattern.
	 *                 - Your own type for fully custom draggables.
	 * @param api      The `VobApi` for this instance (`createItem`, `navigateTo`, …).
	 * @param dropCtx  Drop location: target folder ID, hovered item, current path.
	 *
	 * @example
	 * onExternalDrop(dragCtx, api, dropCtx) {
	 *   const ext = dragCtx as VobExternalDropContext;
	 *   if (ext?.item) api.createItem({ ...ext.item, parentId: dropCtx.targetFolderId });
	 * }
	 */
	onExternalDrop?: (dragCtx: unknown, api: VobApi, dropCtx: VobDropContext) => void;

	// ── Mutation interception ─────────────────────────────────────────────────
	// When any of the hooks below is provided, the browser does NOT perform the
	// corresponding internal state change — the callback owns the outcome.
	// Update the :data prop to reflect the change in the UI.
	//
	// When the hook is absent, the browser mutates its internal registry and
	// emits `onDataChanged` as usual (uncontrolled / in-memory mode).

	/**
	 * Called when items are moved (drag-drop, paste-as-move).
	 * Return nothing; update :data yourself to confirm the move.
	 */
	onMove?: (items: VobItem[], targetFolderId: string | null, api: VobApi) => void;

	/**
	 * Called when items are deleted (Delete key, context menu).
	 * Return nothing; update :data yourself to confirm the deletion.
	 */
	onDelete?: (items: VobItem[], api: VobApi) => void;

	/**
	 * Called when a single item is renamed (inline rename, context menu Rename).
	 * Return nothing; update :data yourself to confirm the rename.
	 */
	onRename?: (item: VobItem, newName: string, api: VobApi) => void;

	/**
	 * Characters that may never appear in a name, stripped as they are typed.
	 *
	 * ── WHY THIS IS NOT `validateName` CALLED ON EVERY KEYSTROKE ────────────────────
	 * Because the whole-name rules are not true of a name being typed. "my folder 2" passes
	 * through "my folder " on the way, and a rule that refuses a trailing space would stop
	 * the space being typed at all. Characters are the only part of a naming rule that holds
	 * at every intermediate state, which is why they are their own hook.
	 *
	 * Applied to the inline rename field and the new-folder prompt, on typing and on paste.
	 * Silent — the character simply never appears — because a dialog per keystroke is worse
	 * than the typo it prevents.
	 *
	 * Greg's friend, renaming a folder in the assets browser: a backslash next to Enter that
	 * nobody noticed until a drop into that folder failed.
	 *
	 * Must be a global regex; it is used with `replace`.
	 */
	illegalNameChars?: RegExp;

	/**
	 * Check a finished name. Answer a sentence saying what is wrong, or null to accept.
	 *
	 * Checked when a rename or a new folder is COMMITTED, which is where the rules that only
	 * make sense about a whole name belong: reserved device names, dot segments, a trailing
	 * space or dot, emptiness. It also catches anything that did not arrive a keystroke at a
	 * time, which `illegalNameChars` cannot see.
	 *
	 * A refusal keeps the existing name and shows the sentence, so the answer is written for
	 * the person who typed it: "that name cannot contain a slash" is actionable and "invalid
	 * name" is not.
	 */
	validateName?: (name: string, item?: VobItem) => string | null;

	/**
	 * Called when a new item is created (toolbar New Folder, context menu, etc.).
	 * Update :data yourself to confirm the creation.
	 *
	 * ── RETURN THE NEW ROW'S ID IF YOU CAN, AND NEW FOLDER OPENS FOR RENAMING ──────
	 * Uncontrolled, the browser knows the id it minted and puts the new folder straight into
	 * its rename editor, which is what every file manager does and what makes the gesture one
	 * action instead of three. Controlled, only the host can name the row it just made — so a
	 * host that returns the id gets the same behaviour, and one that returns nothing is
	 * unchanged and can dispatch `vob:rename-selected` itself. @see createFolder.
	 */
	onCreate?: (
		type: string, name: string, parentId: string | null, api: VobApi,
	) => string | void;
}

// ================================================================
// Theme
// ================================================================

/**
 * Theme object passed as the :theme prop.
 * All values map to CSS custom properties on the root browser element.
 */
export interface VobTheme {
	/**
	 * Which built-in preset's CSS-class colors should cascade as
	 * the baseline before this object's overrides apply. Lets a
	 * "mostly dark with a custom accent" theme inherit dark
	 * fallbacks for every key it doesn't explicitly set, which
	 * matters in particular for Teleport-mounted overlays
	 * (modals, context menus) that can't reach the in-flow
	 * theme class via DOM ancestry.
	 *
	 * Defaults to `'dark'` when omitted.
	 */
	baseTheme?: VobThemePreset;

	// Colors
	backgroundColor?: string;
	backgroundColorAlt?: string;
	surfaceColor?: string;
	surfaceColorRaised?: string;
	borderColor?: string;

	textColor?: string;
	textColorMuted?: string;
	textColorOnAccent?: string;

	accentColor?: string;
	accentColorHover?: string;
	selectionColor?: string;
	selectionBorderColor?: string;

	buttonHoverBackgroundColor?: string;
	buttonActiveBackgroundColor?: string;

	scrollbarTrackColor?: string;
	scrollbarThumbColor?: string;

	rowColorEven?: string;
	rowColorOdd?: string;
	rowColorHover?: string;
	rowColorSelected?: string;

	// Dimensions & Typography
	fontFamily?: string;
	fontSize?: string;
	iconSize?: string;
	rowHeight?: string;
	barHeight?: string;
	borderRadius?: string;
	indentWidth?: string;
	iconColumnWidth?: string;
	iconColumnHeight?: string;
	columnMinWidth?: string;

	/** @deprecated Use rowColorEven/Odd instead. */
	rowColors?: [string, string];
	/** Arbitrary CSS custom property overrides. Keys must start with '--'. */
	cssVars?: Record<string, string>;
}

/** Named built-in theme presets. */
export type VobThemePreset = 'light' | 'dark';

// ================================================================
// Action & Status Contexts
// ================================================================

/**
 * Passed to onClick handlers in buttons, menu items, and keyboard shortcuts.
 * Provides a snapshot of the current browser state plus imperative helpers.
 */
export interface VobActionContext {
	selectedItems: VobItem[];
	currentFolderId: string | null;
	currentPathIds: string[];
	navigateTo: (ids: string[]) => void;
	refresh: () => void;
}

/**
 * Passed to the statusProvider function in VobStatusBarRow.
 */
export interface VobStatusContext {
	/** All items in the current directory (post-filter). */
	currentItems: VobItem[];
	selectedItems: VobItem[];
	currentFolderId: string | null;
	viewMode: string;
}

// ================================================================
// Clipboard
// ================================================================

/** Internal clipboard state for copy/cut/paste operations. */
export interface VobClipboard {
	mode: 'copy' | 'cut';
	itemIds: string[];
}

// ================================================================
// Programmatic API (exposed via defineExpose on VueOmniBrowser)
// ================================================================

/**
 * The API object accessible when holding a template ref to <VueOmniBrowser />.
 * @example
 * const browser = ref<VobApi>();
 * browser.value?.navigateTo('/assets/textures');
 */
export interface VobApi {
	/**
	 * Navigate to the given location.
	 * Accepts an ID string, or a `/`-delimited path string when allowDuplicateNames is false.
	 */
	navigateTo: (pathOrId: string) => void;
	/**
	 * Navigate to an explicit root-to-folder chain of ids.
	 *
	 * For a `dataLoader` source, where `navigateTo` cannot help: it resolves the ancestry by
	 * walking `parentId` through the registry, and with lazy loading the ancestors are not
	 * there yet. A host that knows the path — a filesystem one always does — passes it.
	 */
	navigateToIds: (pathIds: readonly string[]) => void;
	/**
	 * Navigate to the top of the tree.
	 *
	 * Separate from `navigateTo`, which takes an id or a path and therefore has no spelling
	 * for "nowhere" — passing `''` falls through to the id branch, finds no item and warns.
	 * The nav bar's home crumb has always called this internally; a host driving the browser
	 * from outside could reach every folder except the root.
	 */
	goToRoot: () => void;
	/** Returns the currently highlighted VobItem array. */
	getSelection: () => VobItem[];
	/** Programmatically selects items by ID. Clears existing selection first. */
	setSelection: (ids: string[]) => void;
	/**
	 * Open the nav bar's path input, focused, with the current path selected.
	 *
	 * The bar has always been reachable by double-clicking the breadcrumb and by nothing else,
	 * which is a gesture nobody discovers and one a keyboard cannot make. A host that wants an
	 * address-bar shortcut — `ctrl`+`l` is the convention — needs a way in, and a host is the
	 * right place for the binding because the library installs no key listeners.
	 *
	 * No-ops when the browser has no nav-bar row. @see VobPathBarState.
	 */
	openPathInput: () => void;
	/** Re-triggers the dataLoader (or re-reads :data if no loader is configured). */
	refresh: () => void;
	/**
	 * Re-read ONE folder, leaving every other listing alone.
	 *
	 * ── WHY NOT `refresh()` ─────────────────────────────────────────────────────────
	 * That one forgets every folder it has ever loaded, which in a tree with a dozen branches
	 * open means re-reading all of them to update one — and on a slow filesystem that is the
	 * cost the host was trying to avoid in the first place.
	 *
	 * What it is for: a host that answered a listing with what it had and went to find the
	 * rest. The classic is file metadata — a directory enumeration knows every name for
	 * nothing and every size for a separate question each, so a host can paint the names and
	 * ask this to come back once the sizes arrive.
	 *
	 * The folder does not have to be the one on screen. A background pass for a folder the
	 * user has since left updates that listing where it sits, and nothing flickers.
	 *
	 * @param parentId the folder to re-read, or null for the root
	 */
	reloadFolder: (parentId: string | null) => void;
	/** Manually show or hide the loading overlay. */
	setLoading: (loading: boolean) => void;
	/**
	 * Inserts a new item into internal state and emits the change event.
	 * @param data - Item data without `id` (an ID is auto-generated).
	 * @param parentId - Parent item ID, or null for root.
	 */
	createItem: (data: Omit<VobItemInput, 'id'>, parentId?: string | null) => void;
	/** Removes items by ID and triggers UI cleanup (path snapping, deselection). */
	deleteItems: (ids: string[]) => void;
}

// ================================================================
// Drag and Drop (vue-pick-n-plop integration)
// ================================================================

/**
 * The data payload attached to every item dragged OUT of a VueOmniBrowser instance.
 * External drop zones that accept VOB items (keys: VOB.DRAG.KEYS.ITEM / .FOLDER / .ANY)
 * will receive this object as `dragCtx` in their PNP callbacks.
 */
export interface VobDragContext {
	/** The primary item being dragged. */
	item: VobItem;
	/**
	 * All items in the drag — includes `item` plus any co-selected items.
	 * Always an array of at least one element.
	 */
	selectedItems: VobItem[];
	/**
	 * The `instanceId` prop of the VueOmniBrowser instance the drag originated from.
	 * Useful when multiple browser instances share the same page.
	 */
	sourceInstanceId: string | undefined;
	/**
	 * The `config.dataSourceKey` of the source instance.
	 * Receiving browsers compare this against their own key to decide whether
	 * to treat the drop as a same-source move or a foreign drop.
	 */
	dataSourceKey?: string;
}

/**
 * The data payload an external draggable must provide when dropping INTO
 * a VueOmniBrowser instance (keys: VOB.DRAG.KEYS.EXTERNAL).
 *
 * Pass this as `ctx` on a v-pnp-draggable and handle it in `config.onExternalDrop`.
 * The browser makes no automatic state changes for external drops.
 */
export interface VobExternalDropContext {
	/**
	 * The item data to create.  `id` is optional — one will be auto-generated
	 * if omitted.  `parentId` is ignored (the browser sets it from the drop target).
	 */
	item: Omit<VobItemInput, 'id'> & { id?: string };
}

/**
 * Describes where in the browser an external item was dropped.
 * Passed as the third argument to `config.onExternalDrop`.
 */
export interface VobDropContext {
	/**
	 * The folder ID the item was dropped into.
	 * `null` means the item landed at the root level.
	 */
	targetFolderId: string | null;
	/**
	 * The specific VobItem hovered at the moment of the drop, if any.
	 * This is the container row the user dropped onto.
	 * Will be `null` for background / root-level drops.
	 */
	targetItem: VobItem | null;
	/**
	 * The current navigation path (array of folder IDs from the root down to
	 * the open folder at the time of the drop).
	 */
	currentPathIds: string[];
}
