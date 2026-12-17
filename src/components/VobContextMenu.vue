<script setup lang="ts">
/**
 * VobContextMenu.vue
 * Teleport-based right-click context menu.
 *
 * Renders resolved entries from VOB_CONTEXT_MENU_KEY at the cursor position.
 * Closes on click-outside, Escape key, or scroll.
 *
 * Applies the parent browser instance's theme so colours stay consistent
 * even though the menu teleports to <body>.
 */

import { ref, computed, onMounted, onUnmounted, inject, nextTick, watch } from 'vue';
import { VOB_CONTEXT_MENU_KEY, VOB_THEME_KEY } from '../injectionKeys';
import { placeContextMenu } from '../core/menuPlacement';

// ----------------------------------------------------------------
// Injected state
// ----------------------------------------------------------------

const ctx   = inject(VOB_CONTEXT_MENU_KEY)!;
const theme = inject(VOB_THEME_KEY)!;

/** The position and the one-frame hiding, as a style. @see `placed`. */
const menuStyle = computed(() => ({
	top: `${at.value.y}px`,
	left: `${at.value.x}px`,
	visibility: (placed.value ? 'visible' : 'hidden') as 'visible' | 'hidden',
}));

/** Ref to the root menu element, used to detect inside-clicks and to measure it. */
const menuEl = ref<HTMLElement | null>(null);

/**
 * Where the menu actually goes, once there is a menu to measure.
 *
 * ── IT HAS TO EXIST BEFORE ANYONE CAN SAY WHERE IT FITS ─────────────────────────────
 * The opener could only guess: it clamped the horizontal edge against a hard-coded 200px and
 * let the vertical one run off the bottom, with a comment saying as much. Greg met the half it
 * gave up on — *"when right clicking an asset in assets:// or library:// the context menu can
 * clip outside of the main window, making the bottom options not available."*
 *
 * So the menu is put in the document at the pointer, measured, and moved — all before the
 * browser paints, because `nextTick` lands inside the same frame. `placed` keeps it invisible
 * rather than unmounted for that tick: an unmounted menu has no size, which is the problem
 * being solved, and `visibility` leaves it taking up its layout so the measurement is real.
 */
const at = ref<{ x: number; y: number }>({ x: 0, y: 0 });
const placed = ref(false);

watch(() => [ctx.isOpen.value, ctx.position.value] as const, async ([open]) => {
	if (!open) { placed.value = false; return; }
	at.value = ctx.position.value;
	placed.value = false;
	await nextTick();
	const el = menuEl.value;
	if (!el || !ctx.isOpen.value) return;
	const box = el.getBoundingClientRect();
	at.value = placeContextMenu(
		ctx.position.value,
		{ width: box.width, height: box.height },
		{ width: window.innerWidth, height: window.innerHeight },
	);
	placed.value = true;
}, { immediate: true, deep: true });

// ----------------------------------------------------------------
// Global close handlers
// ----------------------------------------------------------------

/**
 * Close the menu on any mousedown outside the menu itself.
 *
 * NOTE: this listener runs with capture=true (fires before any element
 * handler), so we CANNOT rely on @mousedown.stop inside the menu to
 * prevent it. Instead, we explicitly check whether the click target is
 * inside the menu element and skip closing in that case.
 */
function handleGlobalMousedown(event: MouseEvent): void {
	if (!ctx.isOpen.value) return;
	const target = event.target as Node | null;
	if (menuEl.value && target && menuEl.value.contains(target)) return;
	ctx.close();
}

function handleGlobalKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape' && ctx.isOpen.value) {
		event.preventDefault();
		ctx.close();
	}
}

function handleGlobalScroll(): void {
	if (ctx.isOpen.value) ctx.close();
}

/**
 * Run an entry and close, in that order.
 *
 * ── CLOSING BELONGS HERE AND NOT IN EACH ACTION ─────────────────────────────────────
 * It used to be each action's own job, and every built-in remembered. The host-supplied
 * entries — the `{ name, icon, onClick }` shape — could not: the only `close` in scope is this
 * composable's, and a host does not have it. So New Folder (a built-in) closed the menu and the
 * host's own New Palette did not, which reads as a menu that ignored the click until the
 * second one.
 *
 * A convention that every call site has to remember is one that eventually is not, so it moves
 * to the single place every entry goes through. The built-ins' own `close()` calls are left
 * where they are: several of them close BEFORE opening a dialog or an inline rename, and
 * closing twice costs a boolean assignment.
 *
 * `finally`, because an action that throws must not leave a menu on screen with nothing behind
 * it — a modal with no way out is a worse failure than the error itself.
 */
function choose(entry: { action?: () => void }): void {
	try {
		entry.action?.();
	} finally {
		ctx.close();
	}
}

onMounted(() => {
	document.addEventListener('mousedown', handleGlobalMousedown, true);
	document.addEventListener('keydown',   handleGlobalKeydown,   true);
	window.addEventListener('scroll',      handleGlobalScroll,    true);
});

onUnmounted(() => {
	document.removeEventListener('mousedown', handleGlobalMousedown, true);
	document.removeEventListener('keydown',   handleGlobalKeydown,   true);
	window.removeEventListener('scroll',      handleGlobalScroll,    true);
});
</script>

<template>
	<Teleport to="body">
		<Transition name="vob-ctx-fade">
			<div
				v-if="ctx.isOpen.value"
				ref="menuEl"
				class="vob-ctx-menu"
				:class="theme.themeClass.value"
				:style="[theme.overlayStyle.value, menuStyle]"
				role="menu"
			>
				<template v-for="entry in ctx.entries.value" :key="entry.key">
					<!-- Separator -->
					<div v-if="entry.kind === 'separator'" class="vob-ctx-separator" role="separator" />

					<!-- Menu item -->
					<button
						v-else
						class="vob-ctx-item"
						:class="{ 'vob-ctx-item--disabled': entry.disabled }"
						:disabled="entry.disabled"
						role="menuitem"
						@click="choose(entry)"
					>
						<span v-if="entry.icon" class="material-icons vob-ctx-item__icon">
							{{ entry.icon }}
						</span>
						<span class="vob-ctx-item__label">{{ entry.label }}</span>
					</button>
				</template>
			</div>
		</Transition>
	</Teleport>
</template>

<style scoped>
.vob-ctx-fade-enter-active,
.vob-ctx-fade-leave-active {
	transition: opacity 0.08s ease, transform 0.08s ease;
}

.vob-ctx-fade-enter-from,
.vob-ctx-fade-leave-to {
	opacity: 0;
	transform: scale(0.97);
}
</style>
