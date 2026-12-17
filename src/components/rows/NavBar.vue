<script setup lang="ts">

// Every string this component shows goes through the host's translator, or
// through the identity default when there is none. @see src/i18n.ts.
import { useT } from '../../i18n';
const t = useT();
/**
 * NavBar.vue
 * Horizontal navigation bar row.
 *
 * Layout (left → right):
 *   [buttons from config] | [breadcrumb / path input — flex:1] | [search toggle]
 *
 * Breadcrumb behaviour:
 *  - virtualRoot label shown first in muted colour (non-clickable, non-navigable)
 *  - Root shown as a home icon or the first empty crumb
 *  - Each path segment is a clickable button
 *  - When allowDuplicateNames is false, clicking the path text area turns it
 *    into an editable input for direct path entry
 *
 * Search:
 *  - Magnifier icon on the far right
 *  - Clicking it expands an input using flex transition
 *  - Typing updates sortFilter.searchQuery
 *  - Pressing Escape collapses it and clears the query
 */

import { ref, computed, inject, nextTick, watch } from 'vue';
import { vPnpDropzone } from 'vue-pick-n-plop';
import type { VobNavBarRow } from '../../types';
import {
	VOB_ENGINE_KEY,
	VOB_NAVIGATION_KEY,
	VOB_SORT_FILTER_KEY,
	VOB_CONFIG_KEY,
	VOB_DRAG_DROP_KEY,
	VOB_PATH_BAR_KEY,
} from '../../injectionKeys';
import { VOB } from '../../constants';
import VobButton from '../shared/VobButton.vue';

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

const props = defineProps<{
	row: VobNavBarRow;
}>();

// ----------------------------------------------------------------
// Injected state
// ----------------------------------------------------------------

const engine     = inject(VOB_ENGINE_KEY)!;
// Null only for a nav bar mounted outside a browser, which is not a thing a consumer can do
// today — written as optional anyway, because a doorbell nobody rings must not throw.
const pathBar    = inject(VOB_PATH_BAR_KEY, null);
const navigation = inject(VOB_NAVIGATION_KEY)!;
const sortFilter = inject(VOB_SORT_FILTER_KEY)!;
const config     = inject(VOB_CONFIG_KEY)!;
const dragDrop   = inject(VOB_DRAG_DROP_KEY)!;

// ----------------------------------------------------------------
// Breadcrumb segments
// ----------------------------------------------------------------

interface Crumb {
	id: string | null; // null = root
	label: string;
	pathIds: string[]; // The path to navigate to when clicking this crumb
}

const crumbs = computed<Crumb[]>(() => {
	const result: Crumb[] = [{ id: null, label: '', pathIds: [] }]; // root
	for (let i = 0; i < navigation.currentPathIds.value.length; i++) {
		const id = navigation.currentPathIds.value[i];
		result.push({
			id,
			// The consumer's label for a folder not listed yet. @see VobConfig.labelOfId.
			label: engine.nameOf(id),
			pathIds: navigation.currentPathIds.value.slice(0, i + 1),
		});
	}
	return result;
});

const virtualRoot = computed(() => {
	const vr = config.value.virtualRoot;
	if (!vr) return null;
	return typeof vr === 'string' ? { label: vr, icon: undefined } : vr;
});

// ----------------------------------------------------------------
// Path input (direct path entry — disabled when allowDuplicateNames)
// ----------------------------------------------------------------

const pathInputActive = ref(false);
const pathInputValue  = ref('');
const pathInputRef    = ref<HTMLInputElement | null>(null);

/*
	── AND IT GIVES FOCUS BACK ─────────────────────────────────────────────────────────
	Taking focus is the point of opening this input; keeping it afterwards is a trap. The input
	is REMOVED when it closes, so focus falls to `<body>` — and a host that routes keys from an
	element, which is every host that does not listen on `document`, stops hearing anything at
	all. In Noodle's picker that reads as the address-bar shortcut working once: open the bar,
	press Escape, and the key that opened it does nothing ever again.

	So whatever had focus when the bar opened gets it back, if it is still on the page.
*/
let returnFocusTo: HTMLElement | null = null;

function activatePathInput(): void {
	/*
		── THE GATE IS ABOUT OUR PARSER, NOT ABOUT THE INPUT ───────────────────────────
		A `/`-delimited path of NAMES is ambiguous when siblings may share one, which is why
		duplicate names used to take the input away entirely. A `pathHandler` answers with an
		id chain and is not ambiguous at all — so a browser that has one keeps its input.
		@see VobConfig.pathHandlers, and `resolvePath`, which is where the order lives.
	*/
	if (config.value.allowDuplicateNames && (config.value.pathHandlers ?? []).length === 0) return;
	const had = document.activeElement;
	returnFocusTo = had instanceof HTMLElement ? had : null;
	pathInputValue.value = navigation.currentPathString.value;
	pathInputActive.value = true;
	nextTick(() => {
		pathInputRef.value?.select();
	});
}

/*
	Opened from outside — `ctrl`+`l` in a host that binds it. No `immediate`, so the counter's
	initial value is not a request. @see VobPathBarState.
*/
watch(() => pathBar?.openRequest.value ?? 0, () => { activatePathInput(); });

/*
	── ONCE PER OPENING, WHICH IT WAS NOT ──────────────────────────────────────────────
	The input commits on Enter AND on blur, and Enter removes the input — so every committed
	path was navigated to twice and pushed TWO history entries. Which reads as Back being
	broken: press it once after typing a path and the view does not move, because the entry
	behind you is the folder you are already in.

	The guard rather than dropping the blur: committing when focus leaves is the behaviour an
	address bar has, and it is the only way out of the input for a mouse.
*/
function commitPathInput(): void {
	if (!pathInputActive.value) return;
	pathInputActive.value = false;
	giveFocusBack();
	if (pathInputValue.value.trim()) {
		navigation.navigateToPath(pathInputValue.value.trim());
	}
}

function cancelPathInput(): void {
	if (!pathInputActive.value) return;
	pathInputActive.value = false;
	giveFocusBack();
}

/** @see returnFocusTo, which carries the argument. */
function giveFocusBack(): void {
	const back = returnFocusTo;
	returnFocusTo = null;
	// After the input has actually gone: focusing while it is still there and still focused is
	// a move the browser undoes on the next frame.
	nextTick(() => {
		if (back && back.isConnected) back.focus();
	});
}

/*
	── A KEY THIS INPUT HANDLED IS NOT THE HOST'S ANY MORE ─────────────────────────────
	Both of these used to bubble, which was invisible for as long as the only way to open this
	input was a double-click on the breadcrumb. Open it from a host shortcut and it is not
	invisible at all: Noodle's file picker is a modal that closes on Escape, so cancelling the
	path bar closed the whole dialog, and its Enter confirms the pick, so committing a path
	also chose a file and left.

	Neither is the host's bug. A widget that acts on a key owes the rest of the application the
	news, which is what `stopPropagation` is — and `preventDefault` with it, because Enter in a
	bare input is a form submit in anything that wraps one.
*/
function onPathInputKeydown(e: KeyboardEvent): void {
	if (e.key !== 'Enter' && e.key !== 'Escape') return;

	e.preventDefault();
	e.stopPropagation();

	if (e.key === 'Enter') commitPathInput();
	else cancelPathInput();
}

/**
 * The folder Up would navigate to, or undefined at the root.
 *
 * `undefined` rather than `null`, because `null` IS a folder here — the root — and the two
 * cases differ: at the root there is nowhere up to go, so the button is not a drop target at
 * all, whereas one level down it is a drop target meaning "the root".
 */
const upTargetId = computed<string | null | undefined>(() =>
	crumbs.value.length >= 2 ? crumbs.value[crumbs.value.length - 2]!.id : undefined);

/**
 * The drop options for a crumb, or for Up.
 *
 * ── WHY THE NAV BAR TAKES DROPS AT ALL ──────────────────────────────────────────────
 * Without this there is no way to move a file OUT of a folder by dragging: every drop target
 * is a folder you can see, and the one you want is the one you are inside. Every file manager
 * solves it the same way — drop on an ancestor in the path, or on Up — and the trail is
 * already on screen naming exactly those folders.
 *
 * Greg found it the moment drag landed: *"how do I get the file out of the folder?"*
 */
function pathDropOpts(folderId: string | null): object {
	return dragDrop.dropzoneOpts(folderId);
}

function navigateToCrumb(crumb: Crumb): void {
	navigation.navigateTo(crumb.pathIds);
}

// ----------------------------------------------------------------
// Search
// ----------------------------------------------------------------

const searchActive   = ref(false);
const searchInputRef = ref<HTMLInputElement | null>(null);

function activateSearch(): void {
	searchActive.value = true;
	nextTick(() => searchInputRef.value?.focus());
}

function collapseSearch(): void {
	searchActive.value = false;
	sortFilter.setSearchQuery('');
}

function onSearchKeydown(e: KeyboardEvent): void {
	if (e.key === 'Escape') collapseSearch();
}

// Clear search when navigating.
watch(navigation.currentFolderId, () => {
	if (searchActive.value) collapseSearch();
});

// ----------------------------------------------------------------
// Bar height style
// ----------------------------------------------------------------

const barStyle = computed(() =>
	props.row.height ? { height: props.row.height } : {},
);
</script>

<template>
	<div
		class="vob-bar vob-navbar"
		:style="barStyle"
		role="toolbar"
		:aria-label="t('Navigation')"
	>
		<!-- Left buttons from config -->
		<template v-if="row.buttons?.length">
			<template v-for="(entry, i) in row.buttons" :key="i">
				<!--
					Up is wrapped so it can be a drop target: dragging onto it moves an item to
					the parent folder, which is the gesture a hand reaches for first. The
					wrapper exists because the dropzone needs a box of its own — `VobButton` is
					shared, and giving every button a dropzone it almost never wants would be
					the wrong place to put this.
				-->
				<span
					v-if="entry === VOB.BUTTONS.UP && upTargetId !== undefined"
					v-pnp-dropzone="pathDropOpts(upTargetId)"
					class="vob-navbar__up-drop"
				>
					<VobButton :entry="entry" compact />
				</span>
				<VobButton v-else :entry="entry" compact />
			</template>
		</template>

		<!-- Breadcrumb / Path area — takes up remaining space -->
		<div class="vob-navbar__path" :class="{ 'vob-navbar__path--search-open': searchActive }">
			<!-- Direct path input (shown instead of crumbs when editing) -->
			<input
				v-if="pathInputActive"
				ref="pathInputRef"
				v-model="pathInputValue"
				class="vob-navbar__path-input"
				type="text"
				@blur="commitPathInput"
				@keydown="onPathInputKeydown"
			/>

			<!-- Breadcrumb trail -->
			<div
				v-else
				class="vob-navbar__crumbs"
				@dblclick="activatePathInput"
			>
				<!-- Virtual root (non-navigable) -->
				<span
					v-if="virtualRoot"
					class="vob-crumb vob-crumb--virtual"
					:title="virtualRoot.label"
				>{{ virtualRoot.label }}</span>
				<span v-if="virtualRoot" class="vob-crumb-sep" aria-hidden="true">/</span>

				<!-- Root crumb. A drop target too — this is how an item gets back to the top. -->
				<button
					v-pnp-dropzone="pathDropOpts(null)"
					class="vob-crumb vob-crumb--btn"
					:class="{ 'vob-crumb--active': crumbs.length === 1 }"
					:aria-current="crumbs.length === 1 ? 'page' : undefined"
					:title="t('Root')"
					@click="navigation.goToRoot()"
				>
					<span class="material-icons" style="font-size: 14px;" aria-hidden="true">home</span>
				</button>

				<!-- Path segments -->
				<!--
					`crumb.id ?? i` because the root crumb's id is null — a folder with no
					parent — and `null` is not a key. Vue falls back to the index silently,
					so this only showed up once the vendored library was typechecked from a
					target that reads its `.vue` files.
				-->
				<template v-for="(crumb, i) in crumbs.slice(1)" :key="crumb.id ?? i">
					<span class="vob-crumb-sep" aria-hidden="true">/</span>
					<button
						v-pnp-dropzone="pathDropOpts(crumb.id)"
						class="vob-crumb vob-crumb--btn"
						:class="{ 'vob-crumb--active': i === crumbs.length - 2 }"
						:aria-current="i === crumbs.length - 2 ? 'page' : undefined"
						:title="crumb.label"
						@click="navigateToCrumb(crumb)"
					>
						{{ crumb.label }}
					</button>
				</template>
			</div>
		</div>

		<!-- Search toggle (hidden when row.hideSearch is true so a host
		     can drive search via the `searchQuery` prop with its own
		     UI). -->
		<div
			v-if="!row.hideSearch"
			class="vob-navbar__search"
			:class="{ 'vob-navbar__search--open': searchActive }"
		>
			<input
				v-if="searchActive"
				ref="searchInputRef"
				class="vob-navbar__search-input"
				type="search"
				:placeholder="t('Search…')"
				:value="sortFilter.searchQuery.value"
				@input="sortFilter.setSearchQuery(($event.target as HTMLInputElement).value)"
				@keydown="onSearchKeydown"
			/>
			<button
				class="vob-btn vob-navbar__search-btn"
				:class="{ 'vob-navbar__search-btn--active': searchActive }"
				:title="t(searchActive ? 'Close search' : 'Search')"
				:aria-expanded="searchActive"
				:aria-label="t('Toggle search')"
				type="button"
				@click="searchActive ? collapseSearch() : activateSearch()"
			>
				<span class="material-icons" aria-hidden="true">
					{{ searchActive ? 'close' : 'search' }}
				</span>
			</button>
		</div>
	</div>
</template>

<style scoped>
.vob-navbar {
	gap: 2px;
}

/* Path area */
.vob-navbar__path {
	flex: 1;
	min-width: 0;
	display: flex;
	align-items: center;
	height: 100%;
	overflow: hidden;
	transition: max-width 0.2s ease;
}

.vob-navbar__path--search-open {
	max-width: 40%;
}

.vob-navbar__path-input {
	flex: 1;
	height: 22px;
	padding: 0 6px;
	background: var(--vob-bg);
	border: 1px solid var(--vob-accent);
	border-radius: var(--vob-border-radius);
	color: var(--vob-text);
	font-size: var(--vob-font-size);
	font-family: var(--vob-font-family);
	outline: none;
	min-width: 0;
}

/* Breadcrumb trail */
.vob-navbar__crumbs {
	display: flex;
	align-items: center;
	flex-wrap: nowrap;
	overflow: hidden;
	gap: 0;
	height: 100%;
	cursor: default;
	min-width: 0;
}

/*
	The Up button's drop wrapper.

	`inline-flex` rather than `contents`, which would be tidier and does not work: an element
	with `display: contents` generates no box, so it has nothing for the drag manager to
	hit-test against and could never be hovered.
*/
.vob-navbar__up-drop {
	display: inline-flex;
	align-items: center;
	border-radius: var(--vob-border-radius);
}

.vob-crumb {
	white-space: nowrap;
	font-size: var(--vob-font-size);
	font-family: var(--vob-font-family);
}

.vob-crumb--virtual {
	color: var(--vob-text-muted);
	padding: 0 4px;
}

.vob-crumb--btn {
	display: inline-flex;
	align-items: center;
	padding: 0 4px;
	height: 22px;
	background: transparent;
	border: none;
	border-radius: var(--vob-border-radius);
	color: var(--vob-text);
	cursor: pointer;
	transition: background 0.1s, color 0.1s;
	max-width: 160px;
	overflow: hidden;
	text-overflow: ellipsis;
}

.vob-crumb--btn:hover {
	background: var(--vob-btn-hover-bg);
	color: var(--vob-accent);
}

.vob-crumb--active {
	color: var(--vob-text);
	font-weight: 500;
	cursor: default;
	pointer-events: none;
}

.vob-crumb-sep {
	color: var(--vob-text-muted);
	padding: 0 1px;
	font-size: 11px;
	flex-shrink: 0;
}

/* Search */
.vob-navbar__search {
	display: flex;
	align-items: center;
	gap: 2px;
	flex-shrink: 0;
}

.vob-navbar__search-input {
	width: 180px;
	height: 22px;
	padding: 0 6px;
	background: var(--vob-bg);
	border: 1px solid var(--vob-accent);
	border-radius: var(--vob-border-radius);
	color: var(--vob-text);
	font-size: var(--vob-font-size);
	font-family: var(--vob-font-family);
	outline: none;

	/* Clear the default search input chrome */
	&::-webkit-search-cancel-button { display: none; }
}

.vob-navbar__search-btn--active {
	color: var(--vob-accent);
}
</style>
