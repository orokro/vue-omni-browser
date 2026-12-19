# Changelog

## 0.1.2

- **Fixed:** an item or type icon given as a `data:` URI, a `blob:` URL or a custom protocol (`app://`, `asset://`) was drawn as a Material Icons ligature, so the icon slot showed the URL's text instead of the image. Anything with a scheme or a path is now an image; bare names are still ligatures. (`isIconUrl` in `utils/itemIcon.ts`, with tests.)

## 0.1.1

- README rewritten as full documentation: props, data shapes, types, controlled mode, every config option with defaults, rows and buttons, view modes, search, keyboard, context menus, path bar, dialogs, drag and drop keys, API, events, theme keys, translation, and extension points.

## 0.1.0

First release on npm. Carries back the copy that was vendored into (and hardened by) Noodle.

### Breaking (relative to the source on GitHub)

- **`vue-pick-n-plop` is a required peer (`^0.1.0`).** It used to be optional, with a no-op stub aliased in when it was missing; the stub and the hand-written `vue-pick-n-plop.d.ts` are gone.
- **`vue` peer is `^3.5`** (`useTemplateRef`).
- **`vue-virtual-scroller` and `vue-win-mgr` are no longer dependencies.** The list view has its own virtualisation; `vue-win-mgr` is only used by the demo.
- **`style.css` carries only the filled Material Icons set** (the only one the browser renders), so it went from 2.5 MB to about 400 KB. If your app used `material-icons-outlined`, `-round`, `-sharp` or `-two-tone` classes and relied on this package to load them, import `material-icons` yourself.

### Added

- **`config.dataLoader`**: load one folder at a time from an async source, cached per folder, with sequencing so a slow reply for a folder you have left cannot overwrite the one you are in, and an error strip with Retry.
- **`config.searchLoader`** and working **recursive search** ("here and below"), capped by `config.searchLimit` (default 300) with the cut reported, and a debounced query.
- **Virtualised list view**: a folder of 11,000 items opens in about 370 ms instead of 4.7 s.
- **Keyboard**: Home, End, Page Up, Page Down; **type-ahead** (`config.typeAheadMs`); the view now scrolls to keep the selection visible.
- **Item icons**: `item.icon` (ligature, image URL or component) for thumbnails, through one resolver for all views.
- **`config.contextMenu.backgroundMenuItems`**: your own menu for right-clicks on empty space.
- **`config.clipboard`**, **`config.keyboard`**, **`config.keyboardActive`**, **`config.allowNewFolder`**: finer switches than `readOnly`.
- **`onCreate` may return the new item's id**, and New Folder then opens the rename editor on it (controlled mode).
- **Drop onto breadcrumbs and the Up button** to move items out of the current folder.
- **`api.goToRoot()`**; `VOB_API_KEY` and `VOB_VIEWPORT_KEY` exported.
- **Translation seam**: `T_KEY`, `identityTranslate`, `useT` (shared with `vue-win-mgr` and `vue3-node-widgets`).
- TypeScript declarations in `dist/index.d.ts`; 205 tests (`npm test`).

### Fixed

- Image and component icons were silently dropped (each view filtered to ligature strings), so thumbnails never showed.
- The keyboard's Delete and New Folder bypassed `onDelete` / `onCreate`, so in controlled mode an item vanished and came back on the next refresh.
- New Folder existed in four copies that had drifted (the button reused the literal name and skipped `onCreate`).
- A browser with no `instanceId` treated its own drags as foreign, so moving into a folder did nothing.
- `ctrl`+`a` and Delete in the search / path fields acted on the files.
- The keyboard listener could react when nothing was focused (`document.body`), copying files the user was not looking at.
- `.vob-btn` styles were scoped to one component, so the nav and buttons bars drew default grey buttons.
- A `body { font-family }` rule overrode the host page's font.
- Deep search was quadratic and froze on large trees.
- Duplicate `useTemplateRef` calls; two type errors (`NavBar` root crumb key, `useDragDrop` null cast).
- The focus ring around the whole content area is gone.

### Removed

- `@/` imports inside the library (relative paths now; the demo still uses the alias).
