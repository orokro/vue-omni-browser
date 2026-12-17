<script setup lang="ts">
/**
 * IconView.vue
 * Renders the current folder's items as a zoom-aware icon grid.
 *
 * Each cell shows a large icon and the item name (up to two lines).
 * Zoom is read from the view-mode composable; the grid cell dimensions
 * scale proportionally via a CSS custom property `--vob-zoom`.
 */

import { computed, inject, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';
import { useBoxSelection } from '../../core/useBoxSelection';
import type { VobIconSpec, VobItem } from '../../types';
import { itemIcon } from '../../utils/itemIcon';
import VobIcon from '../shared/VobIcon.vue';
import { vFocusSelect } from '../../directives/focusSelect';
import { vPnpDraggable, vPnpDropzone } from 'vue-pick-n-plop';
import {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SELECTION_KEY,
	VOB_VIEW_MODE_KEY,
	VOB_CLIPBOARD_KEY,
	VOB_VISIBLE_KEY,
	VOB_INLINE_RENAME_KEY,
	VOB_CONTEXT_MENU_KEY,
	VOB_OPEN_ITEM_KEY,
	VOB_DRAG_DROP_KEY,
	VOB_VIEWPORT_KEY,
} from '../../injectionKeys';
import { useT } from '../../i18n';

const t = useT();

// ----------------------------------------------------------------
// Injected state
// ----------------------------------------------------------------

const engine       = inject(VOB_ENGINE_KEY)!;
const navigation   = inject(VOB_NAVIGATION_KEY)!;
const selection    = inject(VOB_SELECTION_KEY)!;
const viewMode     = inject(VOB_VIEW_MODE_KEY)!;
const clipboard    = inject(VOB_CLIPBOARD_KEY)!;
const visible      = inject(VOB_VISIBLE_KEY)!;
const inlineRename = inject(VOB_INLINE_RENAME_KEY)!;
const contextMenu  = inject(VOB_CONTEXT_MENU_KEY)!;
const openItem     = inject(VOB_OPEN_ITEM_KEY)!;
const dragDrop     = inject(VOB_DRAG_DROP_KEY)!;

// ----------------------------------------------------------------
// Current items & grid
// ----------------------------------------------------------------

/**
 * What this view draws — computed once for the whole browser. @see useVisibleItems.
 *
 * It used to compose `applyToItems(searchingBelow ? getDescendants : getChildren)` here, as
 * the other three places did. The scope decision belongs in one place, and on a
 * library-sized registry that pipeline is the most expensive thing in the browser.
 */
const currentItems = visible.items;

const orderedIds = computed<string[]>(() => currentItems.value.map((i) => i.id));

/** CSS custom property object passed to the grid container for zoom scaling. */
const zoomStyle = computed(() => ({ '--vob-zoom': viewMode.zoom.value }));

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

/** Returns the icon string for an item. */
function iconFor(item: VobItem): VobIconSpec {
	return itemIcon(item, engine.getTypeDefinition(item.type));
}

// ----------------------------------------------------------------
// Interaction
// ----------------------------------------------------------------

function handleClick(item: VobItem, event: MouseEvent): void {
	if (inlineRename.isRenaming(item.id)) return;
	const mod = event.ctrlKey || event.metaKey ? 'ctrl' : event.shiftKey ? 'shift' : 'none';
	selection.handleClick(item.id, mod, orderedIds.value);
}

function handleDblClick(item: VobItem): void {
	if (inlineRename.isRenaming(item.id)) return;
	openItem.openItem(item);
}

// ----------------------------------------------------------------
// Context menu
// ----------------------------------------------------------------

/**
 * Right-click on an icon cell.
 */
function handleContextMenu(item: VobItem, event: MouseEvent): void {
	if (inlineRename.isRenaming(item.id)) return;
	contextMenu.openForItem(item, event);
}

/**
 * Right-click on the empty grid area.
 */
function handleBgContextMenu(event: MouseEvent): void {
	contextMenu.openForBackground(navigation.currentFolderId.value, event);
}

// ----------------------------------------------------------------
// Box selection
// ----------------------------------------------------------------

const cellRefs = ref<Map<string, HTMLElement>>(new Map());

/*
	── THE KEYBOARD CANNOT SCROLL A VIEW IT CANNOT SEE ─────────────────────────────────
	Page Up and Page Down need a screenful measured in items, and every key that moves the
	selection needs the row brought into sight. Both are facts about this element and these
	rows, so this is where they are handed over. @see useViewport.

	Unregistered on the way out: a view being replaced would otherwise leave a detached
	scroller behind for the next one's keys to move, which scrolls nothing and looks like a
	dead key.
*/
const viewport = inject(VOB_VIEWPORT_KEY, null);
/*
	ONE `useTemplateRef` for this element, shared with the box selection below.

	Two calls with the same name is a Vue warning — *"already exists"* — and the warning is
	right: the ref is registered on the component instance under that name, so the second call
	redefines the first rather than reading it. Caught by the probes, which treat a Vue warning
	as a failure.
*/
const scrollerEl = useTemplateRef('iconView');
onMounted(() => viewport?.register(
	scrollerEl.value as HTMLElement | null,
	(id) => cellRefs.value.get(id) ?? null,
));
onUnmounted(() => viewport?.register(null, () => null));


function setCellRef(id: string, el: Element | null): void {
	if (el) cellRefs.value.set(id, el as HTMLElement);
	else     cellRefs.value.delete(id);
}

function getItemRects(): Map<string, DOMRect> {
	const out = new Map<string, DOMRect>();
	for (const [id, el] of cellRefs.value) {
		out.set(id, el.getBoundingClientRect());
	}
	return out;
}

// Box-select target is the OUTER `.vob-icon-view` (the scrollable
// viewport that fills the panel) rather than `.vob-icon-grid` (the
// inner flex-wrap which only sizes to its row of icons). Otherwise
// clicking in empty space below the icon row — where there's still
// plenty of viewport but no grid pixels — wouldn't start a drag.
// The rubber-band overlay uses `position: fixed` against viewport
// coordinates, so it doesn't matter which ancestor renders it.
const boxSel = useBoxSelection(
	scrollerEl,
	getItemRects,
	orderedIds,
	selection,
	dragDrop.isDragging,
);

// ----------------------------------------------------------------
// Inline rename
// ----------------------------------------------------------------

function handleRenameKeydown(event: KeyboardEvent): void {
	if (event.key === 'Enter') {
		event.preventDefault();
		event.stopPropagation(); // Prevent global keyboard handler from acting on Enter after rename commits.
		inlineRename.commitRename();
	} else if (event.key === 'Escape') {
		event.preventDefault();
		event.stopPropagation();
		inlineRename.cancelRename();
	}
}
</script>

<template>
	<div ref="iconView" class="vob-icon-view" :style="zoomStyle"
		@contextmenu.self.prevent="handleBgContextMenu($event)"
		@click.self="selection.clearSelection()"
		@mousedown="boxSel.onMouseDown($event)">
		<div class="vob-icon-grid"
			@contextmenu.self.prevent="handleBgContextMenu($event)"
			@click.self="selection.clearSelection()"
			v-pnp-dropzone="dragDrop.dropzoneOpts(navigation.currentFolderId.value)">

			<!-- Rubber-band selection overlay -->
			<div
				v-if="boxSel.isSelecting.value && boxSel.rect.value"
				class="vob-box-select"
				:style="{
					left:   boxSel.rect.value.x + 'px',
					top:    boxSel.rect.value.y + 'px',
					width:  boxSel.rect.value.width + 'px',
					height: boxSel.rect.value.height + 'px',
				}"
			/>

			<div
				v-for="item in currentItems"
				:key="item.id"
				:ref="(el) => setCellRef(item.id, el as Element | null)"
				class="vob-icon-cell"
				:class="{
					'vob-icon-cell--selected': selection.isSelected(item.id),
					'vob-icon-cell--cut':      clipboard.isCut(item.id),
					'vob-icon-cell--dragging': dragDrop.isDraggingItem(item.id),
				}"
				@click="handleClick(item, $event)"
				@dblclick="handleDblClick(item)"
				@contextmenu.prevent="handleContextMenu(item, $event)"
				v-pnp-draggable="dragDrop.draggableOpts(item)"
				v-pnp-dropzone="dragDrop.dropzoneOpts(item)"
			>
				<!-- Icon -->
				<div class="vob-icon-cell__icon">
					<VobIcon :icon="iconFor(item)" :item="item" fill />
				</div>

				<!-- Rename mode -->
				<input
					v-if="inlineRename.isRenaming(item.id)"
					v-model="inlineRename.renameValue.value"
					class="vob-inline-rename vob-icon-cell__rename"
					v-focus-select.stem
					@blur="inlineRename.commitRename()"
					@keydown="handleRenameKeydown"
					@click.stop
				/>

				<!-- Normal mode -->
				<span v-else class="vob-icon-cell__name">{{ item.name }}</span>
			</div>
		</div>

		<div v-if="currentItems.length === 0" class="vob-icon-empty">
			{{ t('This folder is empty.') }}
		</div>
	</div>
</template>
