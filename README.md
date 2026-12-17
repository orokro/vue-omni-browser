# vue-omni-browser

A file-browser component for Vue 3. You hand it your own items (files, assets, records, anything with a parent) and it gives you an Explorer/Finder-style browser over them: list, details, icon, column and tree views, breadcrumbs, search, sorting, keyboard navigation, inline rename, clipboard, context menus, and drag and drop.

It never touches a filesystem itself. Every mutation can be routed through your own callbacks, so the browser can sit on top of a project, a database, an IPC bridge or a real disk.

## Install

```bash
npm install vue-omni-browser vue-pick-n-plop
```

| Peer | Version | Why |
|---|---|---|
| `vue` | `^3.5` | |
| `vue-pick-n-plop` | `^0.1.0` | Drag and drop (moving items, dragging items out to the host, dropping things in) |

Register `vue-pick-n-plop` and mount its drag layer once, then import both stylesheets:

```js
import { createApp } from 'vue';
import PNP from 'vue-pick-n-plop';
import 'vue-pick-n-plop/style.css';
import 'vue-omni-browser/style.css';
import App from './App.vue';

createApp(App).use(PNP).mount('#app');
```

```vue
<!-- App.vue, at the root, outside any scrolling container -->
<PNPDragLayer />
```

`vue-omni-browser/style.css` includes the Material Icons font (filled set) used for the built-in icons.

## Quick start

```vue
<script setup>
import { ref } from 'vue';
import { VueOmniBrowser, VOB } from 'vue-omni-browser';

const items = ref([
	{ id: 'docs',            type: 'folder', name: 'Docs',      parentId: null },
	{ id: 'docs/readme.md',  type: 'file',   name: 'readme.md', parentId: 'docs' },
	{ id: 'logo.png',        type: 'image',  name: 'logo.png',  parentId: null },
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
	multiSelect: true,
	onOpen: (item) => console.log('open', item.name),
};
</script>

<template>
	<div style="height: 400px">
		<VueOmniBrowser :data="items" :data-spec="dataSpec" :config="config" theme="dark" />
	</div>
</template>
```

The browser fills its parent, so give the parent a height.

## Props and events

| Prop | |
|---|---|
| `data` | Items, flat or hierarchical (see below) |
| `dataSpec` | Your item types |
| `config` | Behaviour, callbacks and layout (`VobConfig`) |
| `theme` | `'light'`, `'dark'` or a `VobTheme` |
| `instanceId` | Stable id for this browser, reported in drag contexts |
| `selection` (`v-model`) | Selected item ids. `update:selection` also passes the items |
| `searchQuery`, `recursiveSearch`, `viewMode`, `zoom`, `typeFilter` (`v-model`) | Drive the chrome from outside (see Layout) |

| Event | |
|---|---|
| `onDataChanged(items)` | The browser changed its own copy of the data (uncontrolled mode) |
| `onCreate(item)`, `onDelete(items)`, `onRename(item, newName, oldName)`, `onMove(items, targetFolderId)` | After the browser performed that edit itself |
| `navigate(pathIds, pathString)` | The current folder changed |

Other `config` options worth knowing: `virtualRoot` (a muted, non-clickable label before the root crumb, e.g. `'%AppData%'`), `labelOfId` (display names for ids in the trail), `showHidden`, `itemFilter(item)`, `multiSelect`, `enableMaterialIcons`.

## Data

### Items

Pass items through `:data`, in one of two shapes (pick with `config.dataMode`):

- **Flat** (`VOB.DATA_MODE.FLAT`): `{ id, type, name, parentId }`. `parentId: null` is the root.
- **Hierarchical** (`VOB.DATA_MODE.HIERARCHICAL`): `{ id, type, name, children? }`.

Every item may also carry:

| Field | Meaning |
|---|---|
| `hidden` | Hidden unless `config.showHidden` |
| `icon` | Overrides the type's icon for this item (a ligature name, an image URL or a component). This is how thumbnails work |
| `noDelete`, `noRename`, `noDrop` | Per-item guards |

### Types (`dataSpec`)

`dataSpec.types` describes each `type` slug: its `label`, `icon`, whether it is a container (`hasChildren`), extra columns for the details view (`metaKeys`), a per-type context menu, and drag/drop keys.

### Loading on demand

For data that is too big to hand over at once (a real disk), set `config.dataLoader(path)` instead of `:data`. It returns a promise of one folder's children; folders are loaded the first time they are opened and cached until `api.refresh()`. A failed load shows a message with a Retry button.

`config.searchLoader(query, parentId, signal)` does the same for deep search. It may return an array or `{ items, partial }`, where `partial: true` means a cap stopped the search.

## Controlled mode: your callbacks own the data

By default the browser edits its own copy of `:data` and emits `onDataChanged`. For anything real you will want to own the data yourself and re-pass `:data` after each change. Provide the callbacks for the operations you support:

| Callback | Called when |
|---|---|
| `onCreate(type, name, parentId, api)` | New Folder. May return the new item's id, and the browser then opens the rename editor on it |
| `onRename(item, newName, api)` | Inline rename is committed |
| `onDelete(items, api)` | Delete key, context menu or button |
| `onMove(items, targetFolderId, api)` | Items are dragged onto a folder (including breadcrumbs and the Up button) |
| `onExternalDrop(dragCtx, api, dropCtx)` | Something from outside the browser is dropped in |
| `onOpen(item, api)` | Double-click or Enter on a non-folder |

Every route to an operation (keyboard, context menu, buttons) goes through the same callback.

Narrowing what the user may do:

| Option | Effect |
|---|---|
| `readOnly` | Turns off every mutation |
| `allowNewFolder` | Offer New Folder even when `readOnly` (like a save dialog). Defaults to `!readOnly` |
| `clipboard: false` | Removes copy, cut and paste (menu entries and keys) |
| `keyboard: false` | Disables the built-in keyboard handling entirely, for hosts with their own keymap |
| `keyboardActive()` | Decide when the built-in keyboard may respond |
| `validateName`, `illegalNameChars`, `allowDuplicateNames` | Rename / create rules |

## Layout and chrome

`config.rows` decides which bars appear and in what order: `VOB.ROWS.NAV_BAR` (back/forward/up, breadcrumbs, search), `BUTTONS_BAR` (actions, view mode, zoom, type filter), `CONTENT`, `STATUS_BAR`, and `CUSTOM_BAR` with your own component. Buttons are listed by id from `VOB.BUTTONS`, with `VOB.SEPARATOR` between groups.

View modes are `VOB.VIEW_MODES.LIST`, `DETAILS`, `ICONS`, `COLUMNS` and `TREE`.

If you draw your own chrome, drive the browser through props instead, all usable with `v-model`: `searchQuery`, `recursiveSearch`, `viewMode`, `zoom`, `typeFilter`.

## Search

The search box filters the current folder. With `recursiveSearch` it searches the current folder and everything below it. Deep results are capped at `config.searchLimit` (default 300) and the browser says when it cut the list; typing is debounced.

## Keyboard

Arrows, Shift+arrows, Home/End, Page Up/Down, Enter (open), F2 (rename), Delete or Backspace (delete), Ctrl+A/C/X/V, and **type-ahead**: typing letters jumps to the next matching name, and repeating a letter cycles through names starting with it (`config.typeAheadMs`, default 850). A focused text field (search, path entry) keeps its own keys.

Bind more with `config.keyboardShortcuts`, matching `KeyboardEvent.key` names: `[{ keys: ['F4'], action: VOB.ACTIONS.RENAME }]`, or `{ keys, onPress(ctx) }` for your own handler.

## Context menus

`config.contextMenu.menuItems` is the item menu and `backgroundMenuItems` the menu for empty space. Entries are action ids from `VOB.ACTIONS`, `{ name, icon, onClick(ctx), disabled }` objects, `VOB.SEPARATOR`, or a component. Types can add or replace entries with `contextMenu` in their `dataSpec` entry.

## Path entry

Clicking the breadcrumb trail (or `api.openPathInput()`) opens a path field. `config.pathHandlers` let you accept your own path formats: each takes the typed string and returns `{ pathIds, selectId? }` or `null`.

## The API

The component exposes it, so call it on a template ref (`browserRef.value.navigateTo(...)`). The same object is passed to every callback as `api`:

| Method | |
|---|---|
| `navigateTo(pathOrId)`, `navigateToIds(ids)`, `goToRoot()` | Navigation |
| `getSelection()`, `setSelection(ids)` | Selection |
| `refresh()`, `reloadFolder(parentId)`, `setLoading(bool)` | Data |
| `createItem(data, parentId)`, `deleteItems(ids)` | Uncontrolled-mode edits |
| `openPathInput()` | Open the path field |

## Drag and drop

Items are draggable with `vue-pick-n-plop`. Inside one browser, dropping onto a folder moves (calls `onMove`). Out to the host, VOB's items carry the keys in `VOB.DRAG.KEYS` (`vob:item`, `vob:folder`), so any `v-pnp-dropzone` in your app can accept them, and `ctx` tells you which browser (`dataSourceKey`, `sourceInstanceId`) and which items. Into the browser, draggables whose keys match `config.dropKeys` land in `onExternalDrop`.

Give each browser an `instanceId` or `config.dataSourceKey` when several are on screen; one is generated if you do not.

## Theming

`theme` takes `'light'`, `'dark'`, or a `VobTheme` object (colours, font, row height, icon sizes, radii, and raw `cssVars`) layered on a `baseTheme`.

## Translation

Every string the browser shows goes through a translator. Provide one at your app's root; provide nothing and you get the English in the templates.

```js
import { T_KEY } from 'vue-omni-browser';

app.provide(T_KEY, (text, params) => myI18n.translate(text, params));
```

The English text is the key, placeholders are written into the message (`'{n} items'`), and plurals are `'{n} item | {n} items'`. `T_KEY` is the same string `vue-win-mgr` and `vue3-node-widgets` use, so one `provide` covers all of them.

## Building your own views

Everything the built-in components use is exported: injection keys (`VOB_ENGINE_KEY`, `VOB_SELECTION_KEY`, `VOB_NAVIGATION_KEY`, …) and their state types, plus the pure type-ahead helpers (`typeAheadMatch`, `typeAheadPush`, …) and New Folder helpers. TypeScript declarations ship in the package.

## Known limitations

- The list view is virtualised; the icon, column and tree views still render every item, which is why deep search is capped.

## Development

```bash
npm install
npm run dev        # demo app
npm test           # vitest
npm run typecheck  # vue-tsc
npm run build      # library -> dist/
```

MIT
