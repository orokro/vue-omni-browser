/**
 * @file directives/focusSelect.ts
 * @description Vue directive that focuses and selects all text in an input
 * element immediately after it is inserted into the DOM.
 *
 * Use instead of the native `autofocus` attribute on conditionally rendered
 * (`v-if`) inputs — `autofocus` is only honoured by browsers on the initial
 * page load and is not re-triggered when an element is dynamically mounted.
 *
 * Usage in a `<script setup>` component:
 *   import { vFocusSelect } from '../directives/focusSelect';
 *   // then in template: <input v-focus-select ... />
 */

import type { Directive } from 'vue';
import { extensionStart } from '../core/fileName';

/**
 * Vue directive: focuses the element and selects its text on mount.
 *
 * The `.stem` modifier selects only the part before the extension, the way every modern file
 * manager does — renaming `warm.ndlpal` should put the caret around `warm`, because the
 * extension is the file's type rather than its name and replacing it is almost never what the
 * user meant. Without a modifier it selects everything, which is what a path box or a search
 * field wants.
 *
 * @example
 * ```html
 * <input v-focus-select v-model="query" />
 * <input v-focus-select.stem v-model="renameValue" />
 * ```
 */
export const vFocusSelect: Directive<HTMLInputElement> = {
	mounted(el: HTMLInputElement, binding): void {
		el.focus();
		const end = binding.modifiers.stem ? extensionStart(el.value) : -1;
		// `select()` rather than a 0..length range, so an input with no value and a browser
		// with its own idea of "select all" both behave as they always did.
		if (end < 0) el.select();
		else el.setSelectionRange(0, end);
	},
};
