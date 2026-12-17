import { describe, expect, it } from 'vitest';
import { useViewport } from '../src/core/useViewport';

/**
 * How big a page is, and how far to scroll to show a row.
 *
 * ── BOTH ARE MEASUREMENTS, WHICH IS THE POINT AND THE RISK ──────────────────────────
 * Nothing in this file is told a row height or a column count: a list is a grid one column
 * wide, and the same arithmetic has to serve the list, the tree and the icon grid without
 * knowing which it has. That is what makes one implementation enough — and it is also why it
 * is worth a test, because a page size read off the wrong element is a Page Down that moves
 * by one row or by the whole folder, and either reads as the key not working.
 *
 * The elements are plain objects. The three numbers this uses — `offsetTop`, `offsetHeight`,
 * `clientHeight` — plus a rect are the whole surface, so a layout engine here would be a
 * dependency bought to produce numbers the test would have to state anyway.
 */

/** A row at a given top, with a height. */
function row(offsetTop: number, offsetHeight = 20): HTMLElement {
	return { offsetTop, offsetHeight } as HTMLElement;
}

/** A scroller of a given visible height, with a settable scroll position. */
function scroller(clientHeight: number, rect = { top: 0, bottom: clientHeight }): HTMLElement {
	return {
		clientHeight,
		scrollTop: 0,
		getBoundingClientRect: () => rect,
	} as unknown as HTMLElement;
}

/** A viewport over `rows`, keyed by index as a string. */
function over(view: HTMLElement, rows: Record<string, HTMLElement>) {
	const viewport = useViewport();
	viewport.register(view, (id) => rows[id] ?? null);
	return viewport;
}

describe('how big a page is', () => {

	it('is the rows that fit, in a single-column list', () => {
		// 200 tall over a 20 stride is ten rows, and one column because every row has its own
		// `offsetTop`.
		const rows: Record<string, HTMLElement> = {};
		for (let i = 0; i < 20; i++) rows[`i${i}`] = row(i * 20);
		const viewport = over(scroller(200), rows);
		expect(viewport.pageSize(Object.keys(rows))).toBe(10);
	});

	it('counts the columns of a grid and multiplies', () => {
		/*
			The icon view. Four cells share the first `offsetTop`, so a row is four items, and a
			viewport three strides tall holds twelve. Nothing was told the column count: it
			changes with the window and with the icon zoom, which is exactly why it is measured.
		*/
		const rows: Record<string, HTMLElement> = {};
		for (let i = 0; i < 16; i++) rows[`i${i}`] = row(Math.floor(i / 4) * 50);
		const viewport = over(scroller(150), rows);
		expect(viewport.pageSize(Object.keys(rows))).toBe(12);
	});

	it('measures the stride between rows, not a row\'s own height', () => {
		/*
			── A GAP IS PART OF THE PITCH, AND `offsetHeight` CANNOT SEE IT ────────────
			The icon grid has margins. Rows 60 apart whose cells are 50 tall mean three fit in
			200, not four — and the four-row answer is the one that scrolls past items the user
			never saw.
		*/
		const rows: Record<string, HTMLElement> = {};
		for (let i = 0; i < 10; i++) rows[`i${i}`] = row(i * 60, 50);
		const viewport = over(scroller(200), rows);
		expect(viewport.pageSize(Object.keys(rows))).toBe(3);
	});

	it('falls back to one row\'s height when there is only one row', () => {
		// No second row to take a difference from, so the row's own height is the best
		// available answer rather than a reason to give up.
		const viewport = over(scroller(200), { i0: row(0, 25) });
		expect(viewport.pageSize(['i0'])).toBe(8);
	});

	it('never answers zero, however short the scroller', () => {
		// A Page Down that moves nothing is indistinguishable from a key that is not bound.
		const viewport = over(scroller(5), { i0: row(0), i1: row(20) });
		expect(viewport.pageSize(['i0', 'i1'])).toBe(1);
	});

	it('guesses rather than failing when there is nothing to measure', () => {
		/*
			A view that has not mounted, an empty folder, a test environment with no layout.
			Ten is a plausible screenful, and the alternative — moving by one, or by the whole
			list — would be wrong in a way the user would notice.
		*/
		const unregistered = useViewport();
		expect(unregistered.pageSize(['i0'])).toBe(10);
		expect(over(scroller(200), {}).pageSize(['i0'])).toBe(10);
	});
});

describe('bringing a row into view', () => {

	it('scrolls up by exactly the amount that is above the top', () => {
		const view = scroller(100, { top: 0, bottom: 100 });
		const el = { getBoundingClientRect: () => ({ top: -30, bottom: -10 }) } as HTMLElement;
		const viewport = useViewport();
		viewport.register(view, () => el);
		viewport.reveal('x');
		expect(view.scrollTop).toBe(-30);
	});

	it('scrolls down by exactly the amount that is below the bottom', () => {
		const view = scroller(100, { top: 0, bottom: 100 });
		const el = { getBoundingClientRect: () => ({ top: 110, bottom: 130 }) } as HTMLElement;
		const viewport = useViewport();
		viewport.register(view, () => el);
		viewport.reveal('x');
		expect(view.scrollTop).toBe(30);
	});

	it('does nothing at all when the row is already showing', () => {
		/*
			── THE BEHAVIOUR `scrollIntoView` CANNOT EXPRESS ───────────────────────────
			Move by the least that works, so holding Arrow Down walks the list a row at a time
			instead of re-centring on every press. (And it scrolls one element rather than every
			scrollable ancestor, which in an embedded browser means the host page stays put.)
		*/
		const view = scroller(100, { top: 0, bottom: 100 });
		const el = { getBoundingClientRect: () => ({ top: 40, bottom: 60 }) } as HTMLElement;
		const viewport = useViewport();
		viewport.register(view, () => el);
		viewport.reveal('x');
		expect(view.scrollTop).toBe(0);
	});

	it('does nothing when the view has gone', () => {
		// What an unregistered viewport is: a view being torn down hands back null so the next
		// one's keys do not scroll a detached element.
		const viewport = useViewport();
		viewport.register(null, () => null);
		expect(() => viewport.reveal('x')).not.toThrow();
	});
});
