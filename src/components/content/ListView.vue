<script setup lang="ts">
/**
 * ListView.vue
 * Renders the current folder's items in either list or details mode.
 *
 * List mode   — single-column list with icon + name.
 * Details mode — multi-column table with sortable headers and metadata.
 *
 * Both modes share click/double-click handling, inline rename, and
 * cut-item dimming. The active mode is read from the injected view-mode state.
 */

import {
	computed, inject, onMounted, onUnmounted, ref, useTemplateRef, watch, type Ref,
} from 'vue';
import { useBoxSelection } from '../../core/useBoxSelection';
import { useVirtualRows } from '../../core/useVirtualRows';
import type { VobIconSpec, VobItem, VobMetaKeyDefinition } from '../../types';
import { itemIcon } from '../../utils/itemIcon';
import VobIcon from '../shared/VobIcon.vue';
import { VOB } from '../../constants';
import { vFocusSelect } from '../../directives/focusSelect';
import { vPnpDraggable, vPnpDropzone } from 'vue-pick-n-plop';
import {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SELECTION_KEY,
	VOB_SORT_FILTER_KEY,
	VOB_VIEW_MODE_KEY,
	VOB_CLIPBOARD_KEY,
	VOB_DATA_SPEC_KEY,
	VOB_VISIBLE_KEY,
	VOB_INLINE_RENAME_KEY,
	VOB_CONTEXT_MENU_KEY,
	VOB_OPEN_ITEM_KEY,
	VOB_DRAG_DROP_KEY,
	VOB_VIEWPORT_KEY,
	VOB_THEME_KEY,
} from '../../injectionKeys';
import { useT } from '../../i18n';

const t = useT();

// ----------------------------------------------------------------
// Injected state
// ----------------------------------------------------------------

const engine       = inject(VOB_ENGINE_KEY)!;
const navigation   = inject(VOB_NAVIGATION_KEY)!;
const selection    = inject(VOB_SELECTION_KEY)!;
const sortFilter   = inject(VOB_SORT_FILTER_KEY)!;
const viewMode     = inject(VOB_VIEW_MODE_KEY)!;
const clipboard    = inject(VOB_CLIPBOARD_KEY)!;
const dataSpec     = inject(VOB_DATA_SPEC_KEY)!;
const visible      = inject(VOB_VISIBLE_KEY)!;
const inlineRename = inject(VOB_INLINE_RENAME_KEY)!;
const contextMenu  = inject(VOB_CONTEXT_MENU_KEY)!;
const openItem     = inject(VOB_OPEN_ITEM_KEY)!;
const dragDrop     = inject(VOB_DRAG_DROP_KEY)!;

// ----------------------------------------------------------------
// Current items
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



/**
 * The folder a search result came out of, or '' for a row that is simply here.
 *
 * The containing folder's NAME rather than a full path: the path from the root is mostly the
 * breadcrumb repeated on every row, and the one thing a flattened list actually loses is
 * which folder the file is in. A deeper match says its own folder, which is the one you would
 * navigate to.
 */
function whereOf(item: VobItem): string {
	if (!sortFilter.searchingBelow.value) return '';
	const parent = item.parentId;
	if (parent === null || parent === navigation.currentFolderId.value) return '';
	return engine.getItem(parent)?.name ?? '';
}

const isDetailsMode = computed(() => viewMode.viewMode.value === VOB.VIEW_MODES.DETAILS);

// ----------------------------------------------------------------
// Metadata columns (details mode only)
// ----------------------------------------------------------------

interface MetaColumn {
	/** Unique key used for sorting. */
	key: string;
	/** Header label. */
	label: string;
	/** Returns the display string for a given item. */
	getValue: (item: VobItem) => string;
}

/**
 * Derives the set of metadata columns to show.
 * Merges metaKeys from all type definitions present in the current items.
 * String entries use the key as the label; VobMetaKeyDefinition entries use columnName.
 */
const metaColumns = computed<MetaColumn[]>(() => {
	const cols: MetaColumn[] = [];
	const seen = new Set<string>();

	// Collect metaKeys from every type definition in the data spec.
	for (const typeDef of dataSpec.value.types) {
		for (const mk of typeDef.metaKeys ?? []) {
			if (typeof mk === 'string') {
				if (seen.has(mk) || mk === 'name') continue;
				seen.add(mk);
				cols.push({
					key: mk,
					label: mk.charAt(0).toUpperCase() + mk.slice(1),
					getValue: (item: VobItem) => String(item[mk] ?? ''),
				});
			} else {
				const mkDef = mk as VobMetaKeyDefinition;
				const colKey = mkDef.key ?? mkDef.columnName;
				if (seen.has(colKey)) continue;
				seen.add(colKey);
				cols.push({
					key: colKey,
					label: mkDef.columnName,
					getValue: (item: VobItem) => String(mkDef.get(item) ?? ''),
				});
			}
		}
	}

	return cols;
});

// ----------------------------------------------------------------
// Sort header interaction
// ----------------------------------------------------------------

/**
 * Clicks on a details header cell to sort by that column.
 * Delegates to useSortFilter's setSortKey (toggles direction if same key).
 */
function handleHeaderClick(key: string): void {
	sortFilter.setSortKey(key);
}

/**
 * Icon to show next to the active sort column header.
 */
function sortIcon(key: string): string {
	if (sortFilter.sortKey.value !== key) return '';
	return sortFilter.sortDirection.value === 'asc' ? 'arrow_upward' : 'arrow_downward';
}

// ----------------------------------------------------------------
// Item interaction
// ----------------------------------------------------------------

/** Returns the icon string for an item based on its type definition. */
function iconFor(item: VobItem): VobIconSpec {
	return itemIcon(item, engine.getTypeDefinition(item.type));
}

/**
 * Click on an item row: delegates to selection composable with the
 * appropriate modifier ('none', 'ctrl', or 'shift').
 */
function handleClick(item: VobItem, event: MouseEvent): void {
	// Do not handle selection click while renaming this item.
	if (inlineRename.isRenaming(item.id)) return;
	const mod = event.ctrlKey || event.metaKey ? 'ctrl' : event.shiftKey ? 'shift' : 'none';
	selection.handleClick(item.id, mod, orderedIds.value);
}

/**
 * Double-click: navigate into folders, no-op on leaf items.
 */
function handleDblClick(item: VobItem): void {
	if (inlineRename.isRenaming(item.id)) return;
	openItem.openItem(item);
}

// ----------------------------------------------------------------
// Context menu
// ----------------------------------------------------------------

/**
 * Right-click on an item row: ensure item is selected and open the context menu.
 */
function handleContextMenu(item: VobItem, event: MouseEvent): void {
	if (inlineRename.isRenaming(item.id)) return;
	contextMenu.openForItem(item, event);
}

/**
 * Right-click on empty space in the list body.
 */
function handleBgContextMenu(event: MouseEvent): void {
	contextMenu.openForBackground(navigation.currentFolderId.value, event);
}

// ----------------------------------------------------------------
// Inline rename
// ----------------------------------------------------------------

/**
 * Handle keydown on rename input: Enter commits, Escape cancels.
 */
// ----------------------------------------------------------------
// Box selection
// ----------------------------------------------------------------

/** Map of item ID → row element, used for hit-testing during box select. */
const rowRefs = ref<Map<string, HTMLElement>>(new Map());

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
const scrollerEl = useTemplateRef('listBody');
onMounted(() => viewport?.register(
	scrollerEl.value as HTMLElement | null,
	(id) => rowRefs.value.get(id) ?? null,
	/*
		And how to answer the two questions a list that draws only part of itself cannot answer
		by being asked about an element. @see VobViewportVirtual, where both are argued: the
		keyboard measures a page from the rows that exist, and Arrow Down past the window edge
		has to scroll a row into existence rather than quietly do nothing.
	*/
	{
		// In DISPLAY order, derived from the slice rather than from the ref map: a Map is in
		// insertion order, and rows mount and unmount as the window moves, so by the second
		// screenful that order is whatever scrolling happened to produce. `pageSize` reads
		// `offsetTop` off the first element it is given and would be measuring a row from the
		// middle of the window.
		rendered: () => drawn(),
		show: (id) => {
			const at = currentItems.value.findIndex((item) => item.id === id);
			if (at >= 0) virtual.show(at);
		},
	},
));
onUnmounted(() => viewport?.register(null, () => null, null));

/**
 * Only the rows that are on screen, which is what makes a folder of eleven thousand usable.
 *
 * ── EVERY ROW USED TO BECOME DOM, AND THAT WAS THE WHOLE COST ───────────────────────
 * Measured at about 0.38ms a row: opening one folder holding 11,192 files blocked the main
 * thread for ~4,664ms, and a deep search over the same library for ~4,325ms. It is the reason
 * `VobConfig.searchLimit` exists. @see useVirtualRows, which carries the measurement.
 *
 * `rows` is the slice drawn; `padTop` and `padBottom` are the empty space standing in for what
 * is not, so the scrollbar keeps telling the truth about the size of the folder.
 */
const virtual = useVirtualRows(
	scrollerEl as Ref<HTMLElement | null>,
	computed(() => currentItems.value.length),
	// The topmost rendered row, for the stride. @see `drawn`, and the note on `rendered`.
	() => drawn()[0] ?? null,
);

const rows = computed<VobItem[]>(
	() => currentItems.value.slice(virtual.start.value, virtual.end.value),
);

/*
	── AND WHEN A ROW COULD HAVE CHANGED HEIGHT ────────────────────────────────────────
	`rowHeight` is a theme prop and `--vob-row-height` is what the CSS reads, so a host can
	change a row's height without the scroller resizing, without the folder changing and
	without anybody scrolling — which is every trigger the window has. The stride would stay
	stale until the next scroll, and a stale stride is a scrollbar that disagrees with the
	rows: the exact bug a missing `flush: 'post'` had already caused once here.

	The theme's inline variables are the one object that changes when any of them do. `post`,
	because the measurement needs the restyled row and not the one before it.
*/
const theme = inject(VOB_THEME_KEY, null);
if (theme) {
	watch(theme.overlayStyle, () => { virtual.remeasure(); }, { flush: 'post' });
}

/** The row elements of `rows`, in display order, skipping any not yet mounted. */
function drawn(): HTMLElement[] {
	const out: HTMLElement[] = [];
	for (const item of rows.value) {
		const el = rowRefs.value.get(item.id);
		if (el) out.push(el);
	}
	return out;
}

/*
	The stripes USED to be `nth-child(even)`, and that is a real consequence of this change
	rather than a tidy-up: `nth-child` counts the rendered children, so every scroll would
	have re-striped the list under the pointer. The parity has to come from where a row really
	is in the folder.
*/
function striped(at: number): boolean {
	return (virtual.start.value + at) % 2 === 1;
}

/** Called by :ref on each row to register / unregister its element. */
function setRowRef(id: string, el: Element | null): void {
	if (el) rowRefs.value.set(id, el as HTMLElement);
	else     rowRefs.value.delete(id);
}

/** Returns the current bounding rect map for the box-selection hit-test. */
function getItemRects(): Map<string, DOMRect> {
	const out = new Map<string, DOMRect>();
	for (const [id, el] of rowRefs.value) {
		out.set(id, el.getBoundingClientRect());
	}
	return out;
}

const boxSel = useBoxSelection(
	scrollerEl,
	getItemRects,
	orderedIds,
	selection,
	dragDrop.isDragging,
);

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
	<div class="vob-list-view">
		<!-- Details mode: sortable header row -->
		<div v-if="isDetailsMode" class="vob-list-header">
			<div
				class="vob-list-header__cell vob-list-header__cell--name"
				@click="handleHeaderClick('name')"
			>
				{{ t('Name') }}
				<span v-if="sortIcon('name')" class="material-icons vob-sort-icon">
					{{ sortIcon('name') }}
				</span>
			</div>
			<div
				v-for="col in metaColumns"
				:key="col.key"
				class="vob-list-header__cell vob-list-header__cell--meta"
				@click="handleHeaderClick(col.key)"
			>
				{{ col.label }}
				<span v-if="sortIcon(col.key)" class="material-icons vob-sort-icon">
					{{ sortIcon(col.key) }}
				</span>
			</div>
		</div>

		<!-- Scrollable body -->
		<div ref="listBody" class="vob-list-body"
			@contextmenu.self.prevent="handleBgContextMenu($event)"
			@click.self="selection.clearSelection()"
			@mousedown="boxSel.onMouseDown($event)"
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

			<!--
				The rows that are not drawn, as height rather than as elements.

				Spacers rather than a transformed window, for one reason that is not aesthetic:
				`@click.self` on the body is what clears the selection when somebody clicks
				empty space, and `onMouseDown` walks up from the click target looking for a row
				class. A spacer is neither, so both still read it as background. A positioned
				window would have put an element over that space.
			-->
			<div v-if="virtual.padTop.value > 0" :style="{ height: virtual.padTop.value + 'px' }" />

			<div
				v-for="(item, at) in rows"
				:key="item.id"
				:ref="(el) => setRowRef(item.id, el as Element | null)"
				class="vob-list-row"
				:class="{
					'vob-list-row--odd':      striped(at),
					'vob-list-row--selected': selection.isSelected(item.id),
					'vob-list-row--cut':      clipboard.isCut(item.id),
					'vob-list-row--renaming': inlineRename.isRenaming(item.id),
					'vob-list-row--dragging': dragDrop.isDraggingItem(item.id),
				}"
				@click="handleClick(item, $event)"
				@dblclick="handleDblClick(item)"
				@contextmenu.prevent="handleContextMenu(item, $event)"
				v-pnp-draggable="dragDrop.draggableOpts(item)"
				v-pnp-dropzone="dragDrop.dropzoneOpts(item)"
			>
				<!-- Name cell (always present) -->
				<div class="vob-list-cell vob-list-cell--name">
					<VobIcon class="vob-list-icon" :icon="iconFor(item)" :item="item" />

					<!-- Rename mode: show input -->
					<input
						v-if="inlineRename.isRenaming(item.id)"
						v-model="inlineRename.renameValue.value"
						class="vob-inline-rename"
						v-focus-select.stem
						@blur="inlineRename.commitRename()"
						@keydown="handleRenameKeydown"
						@click.stop
					/>

					<!-- Normal mode: show name -->
					<span v-else class="vob-list-name">{{ item.name }}</span>

					<!--
						── AND WHERE IT CAME FROM, WHEN THAT IS NOT WHERE YOU ARE ──────
						A recursive search flattens several folders into one list, and two
						files called `kick.wav` are then indistinguishable — you cannot tell
						which you picked, and you cannot get to the other one. The folder is
						the smallest thing that answers both.

						Only on rows that came from somewhere else: a match in the folder you
						are looking at needs no caption, and putting one on every row would
						make the common case noisier to say something it already knows.
					-->
					<span v-if="whereOf(item)" class="vob-list-where">{{ whereOf(item) }}</span>
				</div>

				<!-- Meta cells (details mode only) -->
				<template v-if="isDetailsMode">
					<div
						v-for="col in metaColumns"
						:key="col.key"
						class="vob-list-cell vob-list-cell--meta"
					>
						{{ col.getValue(item) }}
					</div>
				</template>
			</div>

			<div
				v-if="virtual.padBottom.value > 0"
				:style="{ height: virtual.padBottom.value + 'px' }"
			/>

			<div v-if="currentItems.length === 0" class="vob-list-empty">
				{{ t('This folder is empty.') }}
			</div>
		</div>
	</div>
</template>
