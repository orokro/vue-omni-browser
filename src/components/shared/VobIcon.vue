<script setup lang="ts">
/**
 * VobIcon.vue
 * Renders an icon from one of three sources:
 *  - Material Icons ligature (string, no slash/dot/http prefix)
 *  - Image URL (string starting with '/', './', '../', or 'http')
 *  - Vue component (Component)
 *
 * The `enableMaterialIcons` config flag must be true for ligature rendering.
 * If it's false and a string slug is provided, the icon is silently omitted.
 */

import { computed, inject } from 'vue';
import type { Component } from 'vue';
import type { VobIconSpec, VobItem } from '../../types';
import { VOB_CONFIG_KEY } from '../../injectionKeys';

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

const props = withDefaults(defineProps<{
	icon?: VobIconSpec;
	/** Font size override (falls back to --vob-icon-size CSS variable). */
	size?: string;
	/**
	 * The item this icon is for, handed to a COMPONENT icon as a prop.
	 *
	 * What makes a per-item thumbnail one component rather than one per row: the component is
	 * mounted once per item and told which item it is drawing. A ligature or a URL ignores it.
	 */
	item?: VobItem;
	/**
	 * Fill the space given rather than sitting at one text line.
	 *
	 * A 16px glyph beside a filename and a 96px picture in a grid cell are the same socket
	 * with two jobs. Without this the icon view mounted a thumbnail at `1em` — a component
	 * icon drawn one line high, which reads as "thumbnails do not work".
	 */
	fill?: boolean;
}>(), {
	icon: undefined,
	size: undefined,
	item: undefined,
	fill: false,
});

// ----------------------------------------------------------------
// Injected context
// ----------------------------------------------------------------

const config = inject(VOB_CONFIG_KEY);

// ----------------------------------------------------------------
// Resolved icon type
// ----------------------------------------------------------------

const URL_PREFIXES = ['http://', 'https://', '/', './', '../'];

/**
 * Returns the resolved icon type:
 * - 'material' → render as <span class="material-icons">
 * - 'url'      → render as <img src="...">
 * - 'component'→ render as <component :is="...">
 * - 'none'     → render nothing
 */
const iconType = computed<'material' | 'url' | 'component' | 'none'>(() => {
	const icon = props.icon;
	if (!icon) return 'none';

	if (typeof icon === 'string') {
		if (URL_PREFIXES.some((prefix) => (icon as string).startsWith(prefix))) {
			return 'url';
		}
		// Material icon slug — only render if the font is enabled.
		if (config?.value.enableMaterialIcons) return 'material';
		return 'none';
	}

	return 'component';
});

const iconString = computed<string>(() =>
	typeof props.icon === 'string' ? props.icon : '',
);

const iconComponent = computed<Component | null>(() =>
	typeof props.icon !== 'string' && props.icon ? (props.icon as Component) : null,
);

const sizeStyle = computed(() =>
	props.size ? { fontSize: props.size, width: props.size, height: props.size } : {},
);
</script>

<template>
	<span class="vob-icon" :class="{ 'vob-icon--fill': fill }" :style="sizeStyle">
		<span
			v-if="iconType === 'material'"
			class="material-icons"
		>{{ iconString }}</span>

		<img
			v-else-if="iconType === 'url'"
			:src="iconString"
			class="vob-icon__img"
			alt=""
			aria-hidden="true"
		/>

		<!--
			`fill` is handed on as well as `item`. A component icon is the only kind that has
			to size itself: a ligature and an `<img>` are sized from here, but a component
			draws its own box and cannot read the class on this element without reaching into
			another component's stylesheet. So the socket tells it which of the two it is —
			a glyph on a text line, or a picture filling a cell.
		-->
		<component
			:is="iconComponent"
			v-else-if="iconType === 'component' && iconComponent"
			:item="item"
			:fill="fill"
		/>
	</span>
</template>

<style scoped>
.vob-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	font-size: var(--vob-icon-size, 18px);
	line-height: 1;
	flex-shrink: 0;
}

.vob-icon__img {
	width: 1em;
	height: 1em;
	object-fit: contain;
}

/*
	The thumbnail case. The icon stops being a glyph on a text line and becomes a picture
	filling whatever the view gave it — a grid cell, a column row's leading box — with its
	contents scaled to fit rather than cropped.
*/
.vob-icon--fill {
	width: 100%;
	height: 100%;
}

.vob-icon--fill > * {
	max-width: 100%;
	max-height: 100%;
}

.vob-icon--fill .vob-icon__img {
	width: 100%;
	height: 100%;
}
</style>
