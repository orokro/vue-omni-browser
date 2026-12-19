# vue-omni-browser homepage

The GitHub Pages site for [vue-omni-browser](https://github.com/orokro/vue-omni-browser), served from this `page` branch's `docs/` folder at
**https://orokro.github.io/vue-omni-browser/**.

It is a small Vue 3 + Vite app in the style of the [vue-win-mgr homepage](https://orokro.github.io/Vue-Window-Manager/): a live demo at the top (a real `vue-omni-browser`, not a video), an annotated overview, a features gallery with real screenshots, install links, and the library's README rendered as the docs.

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Build for GitHub Pages

```sh
npm run build
```

This writes the site to `docs/`. Commit `docs/` and push the `page` branch. In the repo's **Settings → Pages**, set the source to **Deploy from a branch**, branch `page`, folder `/docs`.

## Updating the content

| What | Where |
|---|---|
| Docs section | `src/docs.md`: copy the library's `README.md` over it |
| Live demo data (folders, files, thumbnails) | `src/demo/sampleData.js` |
| Live demo side panel | `src/components/LiveDemo.vue` |
| Features gallery text | `src/components/FeatureGrid.vue` |
| Overview code cards (code + red-arrow notes) | `src/shots/cards.js` |
| Logo, background tiles, favicons | `public/img/`, `public/` |

## Re-rendering the screenshots and code cards

The images in `public/img/shots/` and `public/img/code_*.png` are rendered from the real library by a headless browser, from two dev-only pages (`shots.html` and `annot.html`, not part of the built site):

```sh
npm run dev                              # leave running, note the port
npx playwright install chromium          # once
BASE=http://localhost:5173/vue-omni-browser/ npm run shots
```

Edit the states in `src/shots/Shots.vue` (which folder, view, selection) and the interactions in `scripts/shots.mjs` (right-click, rename, drag…).
