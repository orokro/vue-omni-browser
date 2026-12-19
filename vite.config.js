import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({

	// served from https://orokro.github.io/vue-omni-browser/
	base: '/vue-omni-browser/',

	plugins: [
		vue(),
	],

	resolve: {
		alias: {
			'@': fileURLToPath(new URL('./src', import.meta.url))
		},
	},

	build: {
		// GitHub Pages serves the `page` branch's /docs folder
		outDir: 'docs',
		emptyOutDir: true,
	},

});
