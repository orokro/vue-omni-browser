/*
	cards.js
	--------

	The annotated code cards on the homepage's Overview. Each note points at a line
	(0-based) of its card's code.
*/

export const CARDS = {

	setup: {
		lang: 'js',
		code: `import { createApp } from 'vue';
import PNP from 'vue-pick-n-plop';
import 'vue-pick-n-plop/style.css';
import 'vue-omni-browser/style.css';
import App from './App.vue';

createApp(App)
	.use(PNP)
	.mount('#app');`,
		notes: [
			{ line: 1, text: 'Drag & drop comes from vue-pick-n-plop.' },
			{ line: 3, text: 'One stylesheet each (icons font included).' },
			{ line: 7, text: 'Register PNP, and mount <PNPDragLayer /> at your root.' },
		],
	},

	items: {
		lang: 'js',
		code: `const items = ref([
	{ id: 'art',          type: 'folder', name: 'Art',          parentId: null },
	{ id: 'art/logo.png', type: 'image',  name: 'logo.png',     parentId: 'art',
	  icon: thumbnailUrl },
	{ id: 'notes.md',     type: 'doc',    name: 'notes.md',     parentId: null },
]);`,
		notes: [
			{ line: 1, text: 'Your own data: id, type, name, parent.' },
			{ line: 3, text: 'Items can bring their own icon. Thumbnails!' },
			{ line: 4, text: 'Extra fields ride along to your callbacks.' },
		],
	},

	types: {
		lang: 'js',
		code: `const dataSpec = {
	types: [
		{ slug: 'folder', label: 'Folder', icon: 'folder', hasChildren: true },
		{ slug: 'image',  label: 'Image',  icon: 'image',
		  metaKeys: [{ columnName: 'Size', get: (i) => i.sizeLabel }] },
		{ slug: 'doc',    label: 'Doc',    icon: 'description' },
	],
};`,
		notes: [
			{ line: 2, text: 'hasChildren makes a type a folder.' },
			{ line: 4, text: 'metaKeys become Details-view columns.' },
			{ line: 5, text: 'Icons: Material Icons names, URLs, components.' },
		],
	},

	component: {
		lang: 'html',
		code: `<VueOmniBrowser
	:data="items"
	:data-spec="dataSpec"
	:config="{ dataMode: VOB.DATA_MODE.FLAT, onOpen }"
	theme="dark"
	v-model:selection="selected"
	v-model:view-mode="viewMode"
/>`,
		notes: [
			{ line: 1, text: 'Hand it your items and your types...' },
			{ line: 3, text: '...and a config. Everything in it is optional.' },
			{ line: 4, text: 'Light, dark, or your own theme object.' },
			{ line: 6, text: 'v-model selection, view mode, search...' },
		],
	},

	controlled: {
		lang: 'js',
		code: `const config = {
	onCreate: async (type, name, parentId) => {
		const id = await db.createFolder(parentId, name);
		items.value = await db.list();
		return id;
	},
	onRename: (item, newName) => db.rename(item.id, newName),
	onDelete: (items)         => db.remove(items.map(i => i.id)),
	onMove:   (items, folder) => db.move(items.map(i => i.id), folder),
};`,
		notes: [
			{ line: 1, text: 'Every edit can go through your own callbacks.' },
			{ line: 4, text: 'Return the new id: VOB starts renaming it.' },
			{ line: 8, text: 'Keys, buttons, menus and drags share them.' },
		],
	},

	dragout: {
		lang: 'html',
		code: `<div v-pnp-dropzone="{
	keys: VOB.DRAG.KEYS.ITEM,
	onDropped: (dragCtx) => useAsset(dragCtx.item),
}">
	Drop an asset here
</div>`,
		notes: [
			{ line: 1, text: 'VOB items are keyed vob:item / vob:folder...' },
			{ line: 2, text: '...so any drop zone in your app can take them.' },
		],
	},

	translate: {
		lang: 'js',
		code: `import { T_KEY } from 'vue-omni-browser';

app.provide(T_KEY, (text, params) =>
	i18n.translate(text, params));`,
		notes: [
			{ line: 0, text: 'Same key as vue-win-mgr & vue3-node-widgets.' },
			{ line: 2, text: 'One provide translates all three.' },
		],
	},
};
