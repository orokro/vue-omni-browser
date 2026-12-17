<script setup lang="ts">
/**
 * StatusBar.vue
 * Thin informational bar, rendered at the bottom by default.
 *
 * Left side: status text from statusProvider(ctx) or a sensible built-in default.
 * Right side: item count summary.
 */

import { computed, inject } from 'vue';
import { useT } from '../../i18n';
import type { VobStatusBarRow } from '../../types';
import {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SELECTION_KEY,
	VOB_VIEW_MODE_KEY,
} from '../../injectionKeys';

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

const props = defineProps<{
	row: VobStatusBarRow;
}>();

// ----------------------------------------------------------------
// Injected state
// ----------------------------------------------------------------

const engine     = inject(VOB_ENGINE_KEY)!;
const navigation = inject(VOB_NAVIGATION_KEY)!;
const selection  = inject(VOB_SELECTION_KEY)!;
const viewMode   = inject(VOB_VIEW_MODE_KEY)!;

// ----------------------------------------------------------------
// Context and text
// ----------------------------------------------------------------

const currentItems = computed(() =>
	engine.getChildren(navigation.currentFolderId.value),
);

const t = useT();

const statusText = computed<string>(() => {
	if (props.row.statusProvider) {
		return props.row.statusProvider({
			currentItems: currentItems.value,
			selectedItems: selection.selectedItems.value,
			currentFolderId: navigation.currentFolderId.value,
			viewMode: viewMode.viewMode.value,
		});
	}

	const selCount = selection.selectedIds.value.size;
	/*
		── A PLURAL `s` GLUED ON BY A TERNARY ──────────────────────────────────────────
		`item${selCount !== 1 ? 's' : ''}` is English's rule compiled into the source: the
		translator never sees a sentence, only the fragment around a letter the code chose.
		German needs `Element`/`Elemente`, Japanese needs neither, and no amount of catalogue
		fixes a string that was assembled here. @see i18n.ts, where the convention is argued.
	*/
	if (selCount > 0) {
		return t('{n} item selected | {n} items selected', { n: selCount });
	}
	return '';
});

const itemCountText = computed<string>(() => (
	t('{n} item | {n} items', { n: currentItems.value.length })
));

// ----------------------------------------------------------------
// Bar height style
// ----------------------------------------------------------------

const barStyle = computed(() =>
	props.row.height ? { height: props.row.height } : { height: '24px' },
);
</script>

<template>
	<div
		class="vob-bar vob-bar--bottom vob-statusbar"
		:style="barStyle"
		role="status"
		aria-live="polite"
	>
		<span class="vob-statusbar__text">{{ statusText }}</span>
		<span class="vob-statusbar__spacer" />
		<span class="vob-statusbar__count">{{ itemCountText }}</span>
	</div>
</template>

<style scoped>
.vob-statusbar {
	font-size: 11px;
	color: var(--vob-text-muted);
	padding: 0 8px;
	gap: 4px;
}

.vob-statusbar__text {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.vob-statusbar__spacer {
	flex: 1;
}

.vob-statusbar__count {
	flex-shrink: 0;
	white-space: nowrap;
}
</style>
