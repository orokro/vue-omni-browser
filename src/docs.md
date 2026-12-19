# 🗂️ vue-omni-browser

> A data-agnostic file browser for Vue 3. Hand it your own items (files, assets, records, nodes, anything with a parent) and get an Explorer / Finder-style browser over them: list, details, icon, Miller column and tree views, breadcrumbs, search, sorting, keyboard navigation, type-ahead, inline rename, clipboard, context menus and drag and drop.

# Github
[https://github.com/orokro/vue-omni-browser](https://github.com/orokro/vue-omni-browser)

# npm
[https://www.npmjs.com/package/vue-omni-browser](https://www.npmjs.com/package/vue-omni-browser)

---

## 📚 Table of Contents

- [🚀 Introduction](#-introduction)
- [📦 Installation](#-installation)
- [⚡ Quick Start](#-quick-start)
- [🧱 The `<VueOmniBrowser />` Component](#-the-vueomnibrowser--component)
- [🗃️ Your Data](#️-your-data)
  - [Flat vs. Hierarchical](#flat-vs-hierarchical)
  - [Item Fields](#item-fields)
  - [Types: the `dataSpec`](#types-the-dataspec)
  - [Loading on Demand: `dataLoader`](#loading-on-demand-dataloader)
- [🎛️ Uncontrolled vs. Controlled](#️-uncontrolled-vs-controlled)
- [⚙️ Config Reference](#️-config-reference)
- [🧩 Layout: Rows & Buttons](#-layout-rows--buttons)
- [👁️ View Modes & Zoom](#️-view-modes--zoom)
- [🔍 Search](#-search)
- [⌨️ Keyboard](#️-keyboard)
- [📋 Context Menus](#-context-menus)
- [🧭 Paths & the Path Bar](#-paths--the-path-bar)
- [💬 Dialogs](#-dialogs)
- [🤏 Drag & Drop](#-drag--drop)
- [🧠 The API](#-the-api)
- [📣 Events](#-events)
- [🎨 Theming](#-theming)
- [🌐 Translating the UI](#-translating-the-ui)
- [🧰 Building Your Own Pieces](#-building-your-own-pieces)
- [🧼 Wrap Up](#-wrap-up)

---

## 🚀 Introduction

`vue-omni-browser` (VOB) never touches a filesystem. It renders whatever items you give it, and every edit the user makes can be routed through your own callbacks, so the same component can sit on top of an in-memory project, a database, an IPC bridge or a real disk.

It was built for, and hardened by, two real applications (NodeShop and Noodle), so the boring-but-important parts are there: thousands of items, keyboard-only use, several browsers on one screen, drags between browsers and the rest of the app, and hosts that own their own data.

### Core Philosophy

- **Your data, your rules.** VOB keeps a working copy for display; the source of truth can stay with you.
- **One route per operation.** Delete, rename, New Folder, move: the keyboard, the buttons and the context menu all go through the same path and the same callback.
- **Opt out of anything.** Clipboard, keyboard, New Folder, individual bars and buttons can each be turned off.
- **Plays well with others.** Drag and drop is built on [vue-pick-n-plop](https://github.com/orokro/vue-pick-n-plop), so VOB items can be dropped anywhere in your app and your app's draggables can be dropped into VOB.

---

## 📦 Installation

```bash
npm install vue-omni-browser vue-pick-n-plop
```

### Peer Dependencies

| Package | Version | Why |
|---|---|---|
| `vue` | `^3.5` | |
| `vue-pick-n-plop` | `^0.1.0` | Drag and drop: moving items between folders, dragging them out to your app, dropping things in |

The Material Icons font (filled set) used for the built-in icons is bundled into VOB's stylesheet; nothing else to install.

### Setup

Register `vue-pick-n-plop`, import both stylesheets once, and mount the drag layer at your app root:

```js
// main.js
import { createApp } from 'vue';
import PNP from 'vue-pick-n-plop';
import 'vue-pick-n-plop/style.css';
import 'vue-omni-browser/style.css';
import App from './App.vue';

createApp(App).use(PNP).mount('#app');
```

```vue
<!-- App.vue: at the root, outside any scrolling or clipping container -->
<template>
	<MyLayout />
	<PNPDragLayer />
</template>
```

---

## ⚡ Quick Start

```vue
<script setup>
import { ref } from 'vue';
import { VueOmniBrowser, VOB } from 'vue-omni-browser';

const items = ref([
	{ id: 'docs',           type: 'folder', name: 'Docs',      parentId: null },
	{ id: 'docs/readme.md', type: 'file',   name: 'readme.md', parentId: 'docs' },
	{ id: 'logo.png',       type: 'image',  name: 'logo.png',  parentId: null },
]);

const dataSpec = {
	types: [
		{ slug: 'folder', label: 'Folder', icon: 'folder', hasChildren: true },
		{ slug: 'file',   label: 'File',   icon: 'description' },
		{ slug: 'image',  label: 'Image',  icon: 'image' },
	],
};

const config = {
	dataMode: VOB.DATA_MODE.FLAT,
	onOpen: (item) => console.log('open', item.name),
};
</script>

<template>
	<div style="height: 400px">
		<VueOmniBrowser :data="items" :data-spec="dataSpec" :config="config" theme="dark" />
	</div>
</template>
```

The browser fills its parent, so give the parent a size.

---

## 🧱 The `<VueOmniBrowser />` Component

### Props

| Prop | Type | Description |
|---|---|---|
| `data` | `Array` | Your items, flat or hierarchical. Ignored when `config.dataLoader` is set. |
| `dataSpec` | `VobDataSpec` | The item types. See [Types](#types-the-dataspec). |
| `config` | `VobConfig` | Behaviour, callbacks and layout. See [Config Reference](#️-config-reference). |
| `theme` | `'light' \| 'dark' \| VobTheme` | See [Theming](#-theming). |
| `instanceId` | `String` | Stable id for this browser, reported in drag contexts. Generated if omitted. |
| `selection` | `String[]` | Selected ids. Use with `v-model:selection`. |
| `searchQuery` | `String` | Search text. Use with `v-model:searchQuery`. |
| `recursiveSearch` | `Boolean` | Search the current folder and below. Use with `v-model:recursiveSearch`. |
| `viewMode` | `String` | One of `VOB.VIEW_MODES`. Use with `v-model:viewMode`. |
| `zoom` | `Number` | Icon / row zoom. Use with `v-model:zoom`. |
| `typeFilter` | `String \| null` | Show only one type. Use with `v-model:typeFilter`. |

The last six let you hide VOB's own bars and drive it from your own controls.

---

## 🗃️ Your Data

### Flat vs. Hierarchical

Pick the shape with `config.dataMode` (default `'hierarchical'`):

```js
// VOB.DATA_MODE.FLAT: every item names its parent
[
	{ id: 'a',   type: 'folder', name: 'A',     parentId: null },
	{ id: 'a/1', type: 'file',   name: '1.txt', parentId: 'a' },
]

// VOB.DATA_MODE.HIERARCHICAL: children nest
[
	{ id: 'a', type: 'folder', name: 'A', children: [
		{ id: 'a/1', type: 'file', name: '1.txt' },
	] },
]
```

Ids must be unique and stable. Using the item's path as its id works well.

### Item Fields

| Field | Type | Description |
|---|---|---|
| `id` | `String` | Required, unique. |
| `type` | `String` | A `slug` from `dataSpec.types`. |
| `name` | `String` | Display name. |
| `parentId` | `String \| null` | Flat mode only. `null` is the root. |
| `children` | `Array` | Hierarchical mode only. |
| `hidden` | `Boolean` | Hidden unless `config.showHidden`. |
| `icon` | `String \| Component` | This item's own icon, overriding its type's: a Material Icons ligature (`'image'`), an image address (`https://…`, `/img/…`, `data:…`, `blob:…`, `app://…`; this is how thumbnails work) or a Vue component. |
| `noDelete` | `Boolean` | Cannot be deleted. |
| `noRename` | `Boolean` | Cannot be renamed. |
| `noDrop` | `Boolean` | Nothing can be dropped onto it. |

Any other fields you add are kept and handed back to you in callbacks, and can be shown as columns (see `metaKeys`).

### Types: the `dataSpec`

```js
const dataSpec = {
	types: [
		{
			slug: 'image',
			label: 'Image',
			icon: 'image',
			metaKeys: [
				'size',
				{ columnName: 'Dimensions', get: (item) => `${item.w}×${item.h}` },
			],
			contextMenu: { items: [ { name: 'Edit…', icon: 'edit', onClick: (ctx) => edit(ctx.selectedItems) } ] },
		},
	],
};
```

| Field | Type | Description |
|---|---|---|
| `slug` | `String` | The id items refer to in `type`. |
| `label` | `String` | Shown in the type filter and tooltips. |
| `icon` | `String \| Component` | Default icon for items of this type. |
| `hasChildren` | `Boolean` | A container: opens on double-click / Enter, shows an expander in the tree. |
| `metaKeys` | `Array` | Extra columns in the details view: an item field name, or `{ columnName, key?, get(item) }`. |
| `contextMenu` | `{ items, enabled?, override? }` | Extra right-click entries for this type; `override: true` replaces the global menu. |
| `drag` | `{ key }` | Extra drag key for items of this type. |
| `drop` | `{ accepts: String[] }` | Drag keys this type accepts when something is dropped onto it. |

### Loading on Demand: `dataLoader`

For sources too big to hand over at once (a real disk, a remote store), give VOB a loader instead of `:data`:

```js
config.dataLoader = async (path) => {
	const rows = await window.api.listFolder(path);   // your IPC, fetch, …
	return rows.map(r => ({ id: r.path, type: r.isDir ? 'folder' : 'file', name: r.name, parentId: path || null }));
};
```

- Each folder is loaded the first time it is opened, then cached until `api.refresh()` or `api.reloadFolder(id)`.
- A slow reply for a folder the user has already left cannot overwrite the folder they are in.
- A failed load shows the error and a **Retry** button, and is not cached.

`config.searchLoader(query, parentId, signal)` does the same for deep search (see [Search](#-search)). `config.labelOfId(id)` names folders on the breadcrumb trail that have not been listed yet.

---

## 🎛️ Uncontrolled vs. Controlled

**Uncontrolled** (the default): VOB edits its own working copy of `:data` and tells you with events (`onDataChanged`, `onCreate`, `onDelete`, `onRename`, `onMove`). Good for demos and simple tools.

**Controlled**: you own the data. Provide the callbacks for the operations you support, do the work, and pass the new `:data` back in:

```js
const config = {
	dataMode: VOB.DATA_MODE.FLAT,
	onCreate: async (type, name, parentId, api) => {
		const id = await store.createFolder(parentId, name);
		items.value = store.list();
		return id;              // optional: VOB then opens the rename editor on it
	},
	onRename: async (item, newName) => { await store.rename(item.id, newName); items.value = store.list(); },
	onDelete: async (items_)        => { await store.remove(items_.map(i => i.id)); items.value = store.list(); },
	onMove:   async (items_, folder) => { await store.move(items_.map(i => i.id), folder); items.value = store.list(); },
};
```

Every route to an operation (keys, buttons, context menu, drag) calls the same callback, so there is one place to get it right.

---

## ⚙️ Config Reference

### Behaviour

| Option | Type | Default | Description |
|---|---|---|---|
| `dataMode` | `'flat' \| 'hierarchical'` | `'hierarchical'` | How `:data` is read. |
| `multiSelect` | `Boolean` | `true` | Allow selecting several items. |
| `readOnly` | `Boolean` | `false` | Turn off every edit (delete, rename, copy, paste, drop). |
| `allowNewFolder` | `Boolean` | `!readOnly` | Offer New Folder even when `readOnly`, like a save dialog. |
| `clipboard` | `Boolean` | `true` | `false` removes copy, cut and paste (menu entries and keys). |
| `keyboard` | `Boolean` | `true` | `false` installs no key handling at all, for hosts with their own keymap. |
| `keyboardActive` | `() => Boolean` | always | Decide when the built-in keys may respond. |
| `typeAheadMs` | `Number` | `850` | How long type-ahead keeps what you typed. |
| `showHidden` | `Boolean` | `false` | Show items with `hidden: true`. |
| `itemFilter` | `(item) => Boolean` | | Extra filter after `showHidden`. |
| `allowDuplicateNames` | `Boolean` | `false` | Let siblings share a name. Path strings become ambiguous, so the path bar is replaced by breadcrumbs only and path-based `navigateTo()` is refused. |
| `illegalNameChars` | `RegExp` | | Characters stripped as a name is typed. |
| `validateName` | `(name, item?) => String \| null` | | Return an error message to refuse a name. |
| `enableMaterialIcons` | `Boolean` | | Render string icons as Material Icons ligatures. |
| `searchLimit` | `Number` | `300` | Most rows a deep search will draw. |

### Data & Callbacks

| Option | Signature | Description |
|---|---|---|
| `dataLoader` | `(path) => Promise<Item[]>` | Load one folder at a time. See [Loading on Demand](#loading-on-demand-dataloader). |
| `searchLoader` | `(query, parentId, signal) => Promise<Item[] \| { items, partial }>` | Answer deep searches yourself. |
| `labelOfId` | `(id) => String` | Name an unlisted folder on the breadcrumb trail. |
| `onOpen` | `(item, api)` | Double-click, Enter or Open on an item (folders are entered first). |
| `onCreate` | `(type, name, parentId, api) => id?` | New Folder. Return the new id to start renaming it. |
| `onRename` | `(item, newName, api)` | A rename was committed. |
| `onDelete` | `(items, api)` | Items were deleted (after the built-in confirm). |
| `onMove` | `(items, targetFolderId, api)` | Items were dragged into a folder, a breadcrumb or the Up button. |
| `onExternalDrop` | `(dragCtx, api, dropCtx)` | Something from outside this browser was dropped in. See [Drag & Drop](#-drag--drop). |

### Look & Layout

| Option | Type | Description |
|---|---|---|
| `rows` | `RowDefinition[]` | Which bars appear, in order. See [Layout](#-layout-rows--buttons). |
| `contextMenu` | `{ enabled?, menuItems?, backgroundMenuItems? }` | See [Context Menus](#-context-menus). |
| `keyboardShortcuts` | `{ keys, action?, onPress? }[]` | Extra key bindings. See [Keyboard](#️-keyboard). |
| `modals` | `{ alert?, confirm?, prompt? }` | Replace the built-in dialogs. See [Dialogs](#-dialogs). |
| `virtualRoot` | `String \| { label, icon? }` | A muted, non-clickable label before the root crumb, e.g. `'%AppData%'` or `'assets://'`. |
| `pathHandlers` | `((input) => { pathIds, selectId? } \| null)[]` | Accept your own path formats in the path bar. |
| `dataSourceKey` | `String` | Browsers with the same key share data; drags between them are moves. |
| `dropKeys` | `String[]` | Extra drag keys this browser accepts from your app. |

---

## 🧩 Layout: Rows & Buttons

`config.rows` is a list of bars, top to bottom. Leave it out for the default: nav bar, buttons bar, content, status bar.

```js
config.rows = [
	{ type: VOB.ROWS.NAV_BAR, buttons: [VOB.BUTTONS.BACK, VOB.BUTTONS.FORWARD, VOB.BUTTONS.UP] },
	{
		type: VOB.ROWS.BUTTONS_BAR,
		buttons: [VOB.BUTTONS.NEW_FOLDER, VOB.SEPARATOR, VOB.BUTTONS.DELETE],
		viewModeSettings: { availableViewModes: [VOB.VIEW_MODES.LIST, VOB.VIEW_MODES.ICONS], defaultViewMode: VOB.VIEW_MODES.ICONS },
		zoomSettings:     { minZoom: 0.5, maxZoom: 3, defaultZoom: 1 },
		filterSettings:   { availableFilters: ['image', 'file'], defaultFilter: null },
	},
	{ type: VOB.ROWS.CONTENT },
	{ type: VOB.ROWS.STATUS_BAR, statusProvider: (ctx) => `${ctx.currentItems.length} items` },
	{ type: VOB.ROWS.CUSTOM_BAR, component: MyBar, height: '32px' },
];
```

| Row | Options |
|---|---|
| `VOB.ROWS.NAV_BAR` | `buttons`, `height` (default `'40px'`), `hideSearch`. Breadcrumbs, path bar and search live here. |
| `VOB.ROWS.BUTTONS_BAR` | `buttons`, `height`, `viewModeSettings`, `zoomSettings`, `filterSettings`. |
| `VOB.ROWS.CONTENT` | The item views. |
| `VOB.ROWS.STATUS_BAR` | `height`, `statusProvider(ctx)` for the left-hand text. |
| `VOB.ROWS.CUSTOM_BAR` | `component`, `height`. Your own bar. |

**Buttons:** `VOB.BUTTONS.BACK`, `FORWARD`, `UP`, `REFRESH`, `NEW_FOLDER`, `CUT`, `COPY`, `PASTE`, `RENAME`, `DELETE`, plus `VOB.SEPARATOR`, or your own `{ name, icon, toolTipText, onClick(ctx), disabled }`.

---

## 👁️ View Modes & Zoom

| Mode | |
|---|---|
| `VOB.VIEW_MODES.LIST` | One row per item. Virtualised: a folder of 11,000 items opens in about a third of a second. |
| `VOB.VIEW_MODES.DETAILS` | Rows with columns (`metaKeys`). The default. |
| `VOB.VIEW_MODES.ICONS` | A grid of icons / thumbnails. |
| `VOB.VIEW_MODES.COLUMNS` | Miller columns (the Finder-style column view): one column per folder on the path. |
| `VOB.VIEW_MODES.TREE` | An expandable tree. |

Zoom scales icons and rows between `minZoom` and `maxZoom` (default 0.5 to 3).

---

## 🔍 Search

The search box in the nav bar (the magnifier on the right) filters the current folder by name, case-insensitively. Set **recursive search** (`v-model:recursiveSearch`) to search the current folder **and everything below it**. VOB has no built-in switch for it, so put one in your own chrome or in a `CUSTOM_BAR` row.

- Deep results show which folder each item is in.
- At most `config.searchLimit` (default 300) are drawn, and the browser says when it cut the list.
- Typing is debounced, so a large tree is not re-walked on every keystroke.
- With `config.searchLoader`, VOB asks you instead of walking its own copy. Cancelled searches are aborted through `signal`, and a reply for an old query is dropped. Return `{ items, partial: true }` when your own cap stopped the search.

---

## ⌨️ Keyboard

| Keys | Action |
|---|---|
| ↑ / ↓ (Shift to extend) | Move the selection |
| Page Up / Page Down | Move a screenful |
| Home / End | First / last item |
| Enter | Open the selected item (enter a folder) |
| F2 | Rename |
| Delete / Backspace | Delete (with confirm) |
| Ctrl/Cmd + A | Select all |
| Ctrl/Cmd + C / X / V | Copy / cut / paste |
| Escape | Cancel rename, or clear the selection |
| Letters | **Type-ahead:** jump to the next name starting with what you type. Repeat a letter to cycle through names starting with it. |

The selection is always scrolled into view. A focused text field (search box, path bar, rename) keeps its own keys, except Escape.

Add your own with `config.keyboardShortcuts`, matching `KeyboardEvent.key` names:

```js
config.keyboardShortcuts = [
	{ keys: ['F4'], action: VOB.ACTIONS.RENAME },
	{ keys: ['i'],  onPress: (ctx) => showInfo(ctx.selectedItems) },
];
```

Built-in keys take precedence. Use `config.keyboard: false` to switch VOB's keys off entirely (for example when your app has a rebindable keymap), and `config.keyboardActive` to decide when they apply.

---

## 📋 Context Menus

Right-clicking an item shows **Open, Rename, Copy, Cut, Paste, Delete** by default (entries that do not apply are greyed or hidden). Right-clicking empty space shows **New Folder, Select All, Paste**.

```js
config.contextMenu = {
	menuItems: [
		VOB.ACTIONS.OPEN,
		VOB.SEPARATOR,
		{ name: 'Reveal in Explorer', icon: 'folder_open', onClick: (ctx) => reveal(ctx.selectedItems[0]) },
		VOB.ACTIONS.DELETE,
	],
	backgroundMenuItems: [VOB.ACTIONS.NEW_FOLDER, { name: 'Import…', icon: 'upload', onClick: importFiles }],
};
```

Entries can be an action id from `VOB.ACTIONS` (`OPEN`, `RENAME`, `COPY`, `CUT`, `PASTE`, `DELETE`, `NEW_FOLDER`, `SELECT_ALL`), `VOB.SEPARATOR`, an object `{ name, icon, toolTipText, onClick(ctx), disabled }`, or a Vue component. `onClick` receives `{ selectedItems, currentFolderId, currentPathIds, navigateTo, refresh }`.

Types can add their own entries through `dataSpec` (see [Types](#types-the-dataspec)).

---

## 🧭 Paths & the Path Bar

Clicking the breadcrumb trail (or calling `api.openPathInput()`) turns it into a text field with the current path selected. Type a path of folder names and press Enter to go there. (Not available with `allowDuplicateNames`, where a name path could mean two places.)

`config.pathHandlers` lets you accept your own formats, tried in order. Each returns the chain of folder ids to open, and optionally an item to select there, or `null` to pass:

```js
config.pathHandlers = [
	(input) => input.startsWith('assets://')
		? { pathIds: toIds(input.slice(9)), selectId: null }
		: null,
];
```

---

## 💬 Dialogs

VOB asks before deleting and prompts for names. It ships its own themed dialogs; replace any of them with yours:

```js
config.modals = {
	alert:   (message) => myAlert(message),                 // Promise<void>
	confirm: (message) => myConfirm(message),               // Promise<boolean>
	prompt:  (message, defaultValue) => myPrompt(message, defaultValue),   // Promise<string | null>
};
```

---

## 🤏 Drag & Drop

Drag and drop uses [vue-pick-n-plop](https://github.com/orokro/vue-pick-n-plop), so VOB's drags and your app's drags are the same system.

**Inside a browser.** Drag items onto a folder, a breadcrumb or the Up button to move them (`onMove`). The breadcrumbs are how you move something *out* of the folder you are in.

**Out of VOB into your app.** VOB items carry PNP keys you can accept anywhere:

```vue
<div v-pnp-dropzone="{ keys: VOB.DRAG.KEYS.ITEM, onDropped: (ctx) => useAsset(ctx.item) }" />
```

| Key | Value | Use |
|---|---|---|
| `VOB.DRAG.KEYS.ITEM` (`FILE`, `ASSET`, `CARD`, `NODE`, `ENTRY`) | `'vob:item'` | Leaves |
| `VOB.DRAG.KEYS.FOLDER` (`GROUP`, `COLLECTION`, `CATEGORY`, `BUCKET`) | `'vob:folder'` | Containers |
| `VOB.DRAG.KEYS.ANY` | `'vob:item\|vob:folder'` | Either |
| `VOB.DRAG.KEYS.EXTERNAL` | `'vob:external'` | Your app's things, dropped into VOB |

The drag context is `{ item, selectedItems, sourceInstanceId, dataSourceKey }`.

**From your app into VOB.** Give your draggables the `vob:external` key (or any key listed in `config.dropKeys`), and handle `onExternalDrop(dragCtx, api, dropCtx)`. `dropCtx` tells you where it landed: `{ targetFolderId, targetItem, currentPathIds }`.

**Between browsers.** Browsers with the same `config.dataSourceKey` treat drags between them as moves; anything else is foreign and goes to `onExternalDrop`. Give each browser an `instanceId` when several are on screen.

---

## 🧠 The API

The component exposes its API on a template ref, and passes the same object to every callback as `api`:

```vue
<VueOmniBrowser ref="browser" … />
<script setup>
const browser = ref();
browser.value.navigateTo('docs/images');
</script>
```

| Method | Description |
|---|---|
| `navigateTo(pathOrId)` | Go to a folder by id or path string. |
| `navigateToIds(ids)` | Go to an explicit root-to-folder chain of ids. |
| `goToRoot()` | Go to the top. |
| `getSelection()` | The selected items. |
| `setSelection(ids)` | Select items by id. |
| `openPathInput()` | Open the path bar, focused. |
| `refresh()` | Re-run `dataLoader` (or re-read `:data`). |
| `reloadFolder(parentId)` | Re-load one folder only. |
| `setLoading(bool)` | Show or hide the loading overlay. |
| `createItem(data, parentId?)` | Add an item (uncontrolled mode). |
| `deleteItems(ids)` | Remove items (uncontrolled mode). |

---

## 📣 Events

| Event | Arguments | When |
|---|---|---|
| `onDataChanged` | `(items)` | VOB changed its own copy of the data (uncontrolled mode). |
| `onCreate` | `(item)` | VOB created an item itself. |
| `onDelete` | `(items)` | VOB deleted items itself. |
| `onRename` | `(item, newName, oldName)` | VOB renamed an item itself. |
| `onMove` | `(items, targetFolderId)` | VOB moved items itself. |
| `navigate` | `(pathIds, pathString)` | The current folder changed. |
| `update:selection` | `(ids, items)` | Selection changed. |
| `update:searchQuery`, `update:recursiveSearch`, `update:viewMode`, `update:zoom`, `update:typeFilter` | `(value)` | For `v-model`. |

---

## 🎨 Theming

```vue
<VueOmniBrowser theme="dark" />
<VueOmniBrowser :theme="{ baseTheme: 'dark', accentColor: '#00a98f', rowHeight: '26px' }" />
```

A theme object is layered over `baseTheme` (`'light'` or `'dark'`, default `'dark'`). Every key is optional:

| Group | Keys |
|---|---|
| Surfaces | `backgroundColor`, `backgroundColorAlt`, `surfaceColor`, `surfaceColorRaised`, `borderColor` |
| Text | `textColor`, `textColorMuted`, `textColorOnAccent`, `fontFamily`, `fontSize` |
| Accent & selection | `accentColor`, `accentColorHover`, `selectionColor`, `selectionBorderColor` |
| Buttons | `buttonHoverBackgroundColor`, `buttonActiveBackgroundColor` |
| Rows | `rowColorEven`, `rowColorOdd`, `rowColorHover`, `rowColorSelected`, `rowHeight` |
| Sizes | `iconSize`, `barHeight`, `borderRadius`, `indentWidth`, `iconColumnWidth`, `iconColumnHeight`, `columnMinWidth` |
| Anything else | `cssVars: { '--vob-…': '…' }` |

VOB sets no styles outside its own container, so it will not change your page's fonts or colours.

---

## 🌐 Translating the UI

Every string VOB shows goes through a translator. Provide one at your app's root; provide nothing and you get English.

```js
import { T_KEY } from 'vue-omni-browser';

app.provide(T_KEY, (text, params) => myI18n.translate(text, params));
```

The English text is the key (`t('New Folder')`), placeholders are written into the message (`'Zoom: {percent}%'`), and plurals use `'{n} item | {n} items'`. `T_KEY` is the same string [vue-win-mgr](https://github.com/orokro/Vue-Window-Manager) and [vue3-node-widgets](https://github.com/orokro/vue3-node-widgets) use, so one `provide` translates all three.

---

## 🧰 Building Your Own Pieces

Custom bars, menu entries and buttons can reach VOB's internals through injection keys: `VOB_ENGINE_KEY`, `VOB_NAVIGATION_KEY`, `VOB_SELECTION_KEY`, `VOB_SORT_FILTER_KEY`, `VOB_VIEW_MODE_KEY`, `VOB_CLIPBOARD_KEY`, `VOB_CONFIG_KEY`, `VOB_DATA_SPEC_KEY`, `VOB_INLINE_RENAME_KEY`, `VOB_MODAL_KEY`, `VOB_CONTEXT_MENU_KEY`, `VOB_THEME_KEY`, `VOB_OPEN_ITEM_KEY`, `VOB_DRAG_DROP_KEY`, `VOB_API_KEY`, `VOB_VIEWPORT_KEY`.

Also exported: the type-ahead rule as plain functions (`typeAheadMatch`, `typeAheadPush`, `typeAheadTarget`, …) so a list of your own can behave exactly like VOB's, and the New Folder helpers (`createFolder`, `beginRename`, `canCreateFolder`).

The package is written in TypeScript and ships its declarations; every option and context above is an exported type (`VobConfig`, `VobItem`, `VobApi`, `VobDragContext`, …).

---

## 🧼 Wrap Up

### Checklist

- `vue-pick-n-plop` is installed, registered with `app.use(PNP)`, and `<PNPDragLayer />` is mounted at the root.
- `vue-omni-browser/style.css` and `vue-pick-n-plop/style.css` are imported once.
- The browser's parent has a height.
- `config.dataMode` matches the shape of your `:data`.
- Every `type` on an item has a matching `slug` in `dataSpec.types`, with `hasChildren: true` on folders.
- In controlled mode, each callback updates your data and passes the new `:data` back.

### Known Limitations

- The list view is virtualised; the icon, Miller column and tree views still render every item in the folder, which is why deep search is capped.

### Development

```bash
npm install
npm run dev        # demo app
npm test           # vitest
npm run typecheck  # vue-tsc
npm run build      # library → dist/
```

---

MIT Licensed · Made by [Greg Miller](https://github.com/orokro)
