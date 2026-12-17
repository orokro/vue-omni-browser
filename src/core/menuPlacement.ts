/**
 * @file core/menuPlacement.ts
 * @description Where a context menu goes so that all of it is on screen.
 *
 * ── IT GUESSED THE WIDTH AND IGNORED THE HEIGHT ─────────────────────────────────────
 * The version this replaces was three lines and said so itself:
 *
 *     // Clamp so the menu stays within the viewport (approximate — we don't
 *     // know the menu height yet, so we just guard the right edge for now).
 *     const MENU_WIDTH = 200;
 *     const x = Math.min(event.clientX, window.innerWidth - MENU_WIDTH - 8);
 *     const y = event.clientY;
 *
 * So a menu opened near the bottom simply ran off it, and Greg met that: *"when right clicking
 * an asset in assets:// or library:// the context menu can clip outside of the main window,
 * making the bottom options not available."* Nothing downstream helped — the rule had no
 * `max-height` and no `overflow`, so the entries past the edge were not scrollable either.
 *
 * ── MEASURE, THEN PLACE ─────────────────────────────────────────────────────────────
 * The reason it guessed is that the menu does not exist when the press is handled. The answer
 * is not a better guess: it is to put the menu in the document, read it, and move it before
 * anything is drawn. @see `VobContextMenu`, which keeps it invisible for that one frame.
 *
 * Two other menus in this application already clamp, by two different policies — one flips
 * above or below, the other corrects both axes with a transform. This is a third, and it is
 * deliberately the flipping kind: a menu that has been *clamped* sits with its edge against
 * the window and its first entry somewhere other than the pointer, while a menu that has been
 * *flipped* still has a corner at the pointer, which is where the eye already is.
 */

/** A point, in client coordinates. */
export interface MenuPoint {
	x: number;
	y: number;
}

/** How far the menu must stay from the edge of the window. */
export const MENU_MARGIN = 8;

/**
 * Place one axis: at the pointer if it fits, flipped back over the pointer if it does not, and
 * hard against the near edge only when neither fits.
 *
 * The last case is a menu taller than the window, which is a real state — a long list on a
 * short window — and the honest answer is "start at the top and let the component scroll".
 */
function along(at: number, size: number, limit: number, margin: number): number {
	if (at + size <= limit - margin) return at;
	const flipped = at - size;
	if (flipped >= margin) return flipped;
	return Math.max(margin, Math.min(at, limit - margin - size));
}

/**
 * Where to put a menu of this size, opened at this point.
 *
 * @param at     where the pointer was, in client coordinates
 * @param size   the menu as measured, after it has been laid out
 * @param bounds the window it has to stay inside
 */
export function placeContextMenu(
	at: MenuPoint,
	size: { width: number; height: number },
	bounds: { width: number; height: number },
	margin: number = MENU_MARGIN,
): MenuPoint {
	return {
		x: along(at.x, size.width, bounds.width, margin),
		y: along(at.y, size.height, bounds.height, margin),
	};
}
