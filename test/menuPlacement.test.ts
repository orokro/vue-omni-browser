import { describe, expect, it } from 'vitest';
import { MENU_MARGIN, placeContextMenu } from '../src/core/menuPlacement';

/**
 * Where a context menu goes so that all of it is on screen.
 *
 * Greg: *"when right clicking an asset in assets:// or library:// the context menu can clip
 * outside of the main window, making the bottom options not available."*
 *
 * The code it replaces clamped X against a HARD-CODED width and passed Y straight through, and
 * admitted both in a comment. What is asserted here is the arithmetic; that the menu is
 * measured before it is placed is a statement about frames and lives in `.probe/ctx.mjs`.
 */

const win = { width: 1000, height: 800 };
const menu = { width: 200, height: 300 };

describe('placing a context menu', () => {

	it('at the pointer, when it fits there', () => {
		expect(placeContextMenu({ x: 100, y: 100 }, menu, win)).toEqual({ x: 100, y: 100 });
	});

	/*
		── FLIPPED, NOT CLAMPED ────────────────────────────────────────────────────────
		A clamped menu sits with its edge against the window and its first entry somewhere
		other than the pointer. A flipped one still has a corner where the eye already is —
		which is what every desktop does, and the reason this is worth a test rather than a
		`Math.min`.
	*/
	it('and flipped back over it when it does not', () => {
		expect(placeContextMenu({ x: 900, y: 100 }, menu, win)).toEqual({ x: 700, y: 100 });
		expect(placeContextMenu({ x: 100, y: 700 }, menu, win)).toEqual({ x: 100, y: 400 });
	});

	it('on both axes at once, in the corner that needs it most', () => {
		expect(placeContextMenu({ x: 950, y: 780 }, menu, win)).toEqual({ x: 750, y: 480 });
	});

	/*
		The exact boundary, because an off-by-one here is a menu whose last entry is half
		visible — which is the symptom being fixed and the one nobody reports twice.
	*/
	it('counting the margin as part of what has to fit', () => {
		const justFits = win.height - menu.height - MENU_MARGIN;
		expect(placeContextMenu({ x: 0, y: justFits }, menu, win).y).toBe(justFits);
		expect(placeContextMenu({ x: 0, y: justFits + 1 }, menu, win).y).toBe(justFits + 1 - menu.height);
	});

	/*
		── A MENU TALLER THAN THE WINDOW ───────────────────────────────────────────────
		A real state: a long list on a short window. Neither position fits, so it starts at the
		top margin and the component scrolls — which is the other half of this fix, since the
		rule it replaces had no `max-height` and no `overflow` either, so entries past the edge
		were not reachable by scrolling or any other means.
	*/
	it('and a menu taller than the window starts at the top', () => {
		const tall = { width: 200, height: 900 };
		expect(placeContextMenu({ x: 100, y: 400 }, tall, win).y).toBe(MENU_MARGIN);
	});

	it('and never lets either axis go negative', () => {
		const huge = { width: 2000, height: 2000 };
		const at = placeContextMenu({ x: 10, y: 10 }, huge, win);
		expect(at.x).toBeGreaterThanOrEqual(0);
		expect(at.y).toBeGreaterThanOrEqual(0);
	});

	/*
		── WHEN NEITHER POSITION FITS, THE LAST RESORT HAS TWO ANSWERS ─────────────────
		Both reachable, and worked out rather than guessed at — the first version of this test
		expected the pointer to win and it does not.

		If the menu fits in the window at all, it is pinned to the FAR margin, which is as close
		to the pointer as it can legally get. If it does not fit even then, it is pinned to the
		NEAR one, so the entries that are reachable are the ones at the top.
	*/
	it('pins to the far margin when the menu fits but not at the pointer', () => {
		const narrow = { width: 300, height: 800 };
		// 300 holds a 200-wide menu with both margins, but not starting at x=150.
		expect(placeContextMenu({ x: 150, y: 0 }, menu, narrow).x).toBe(300 - MENU_MARGIN - 200);
	});

	it('and to the near one when it does not fit at all', () => {
		const tiny = { width: 210, height: 310 };
		expect(placeContextMenu({ x: 5, y: 5 }, menu, tiny))
			.toEqual({ x: MENU_MARGIN, y: MENU_MARGIN });
	});
});
