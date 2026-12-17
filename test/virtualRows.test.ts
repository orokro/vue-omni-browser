import { describe, expect, it } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useVirtualRows } from '../src/core/useVirtualRows';

/**
 * Which rows are worth putting in the DOM.
 *
 * ── WHAT IS WORTH ASSERTING, WHICH IS NOT "DOES IT SLICE" ───────────────────────────
 * Three things here are wrong silently, and a list that is quietly wrong still draws:
 *
 *   **the spacers not adding up.** `padTop + rendered + padBottom` has to equal the folder's
 *   full height or the scrollbar disagrees with the rows — which is not a cosmetic complaint:
 *   it means the last rows cannot be scrolled to at all. That happened on the page before this
 *   file existed, because the stride was never measured after the first paint;
 *
 *   **a window that renders nothing.** A scroller with no height yet — mounted into a hidden
 *   window, or read before layout — must not answer an empty range, because a list that draws
 *   no rows is indistinguishable from an empty folder;
 *
 *   **and `show`, which is the one thing a virtual list cannot do by asking the DOM.** Arrow
 *   Down past the bottom of the window selects a row that does not exist, and if nothing
 *   scrolls, the key looks broken.
 */

/**
 * A scroller, faked, because jsdom has no layout.
 *
 * `clientHeight` and `offsetHeight` are getters on the prototype and not writable on an
 * element, so this is a plain object with the four properties the composable actually reads.
 * Which is also the honest shape of the dependency: it reads a scroll position, a height, and
 * one row's height.
 */
function fakeScroller(clientHeight: number, rowHeight: number) {
	const el = {
		clientHeight,
		scrollTop: 0,
		addEventListener: () => {},
		removeEventListener: () => {},
	} as unknown as HTMLElement;
	const row = { offsetHeight: rowHeight } as unknown as HTMLElement;
	return { el, row };
}

function rig(options: {
	count: number;
	clientHeight?: number;
	rowHeight?: number;
	/** Null until the first row is rendered, which is the chicken-and-egg case. */
	measurable?: boolean;
}) {
	const { el, row } = fakeScroller(options.clientHeight ?? 300, options.rowHeight ?? 30);
	const count = ref(options.count);
	const scroller = ref<HTMLElement | null>(el);
	const scope = effectScope();
	const virtual = scope.run(() => useVirtualRows(
		scroller, count, () => (options.measurable === false ? null : row),
	))!;
	return { virtual, el, count, scroller, scope };
}

/** What a view would actually render, given the window. */
const drawn = (v: { start: { value: number }; end: { value: number } }): number =>
	v.end.value - v.start.value;

describe('the window', () => {

	it('renders a screenful and not a folder', async () => {
		const { virtual } = rig({ count: 10_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		// Ten rows fit; the rest is overscan. Nowhere near ten thousand, which is the point.
		expect(drawn(virtual)).toBeLessThan(40);
		expect(virtual.start.value).toBe(0);
	});

	it('moves with the scroll position', async () => {
		const { virtual, el } = rig({ count: 10_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		el.scrollTop = 3000; // row 100
		virtual.remeasure();

		expect(virtual.start.value).toBeLessThanOrEqual(100);
		expect(virtual.end.value).toBeGreaterThan(100);
		expect(drawn(virtual)).toBeLessThan(40);
	});

	/**
	 * ── THE ONE THAT MATTERS, AND THE ONE THAT WENT WRONG ──────────────────────────
	 * If the three heights do not add up to the folder's, the scrollbar is lying. Which is not
	 * a cosmetic problem: it means the bottom of the list is somewhere the user cannot scroll
	 * to, and the files there might as well not exist.
	 */
	it('adds up to the whole folder, wherever it is scrolled to', async () => {
		const { virtual, el } = rig({ count: 5_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		const whole = 5_000 * 30;

		for (const at of [0, 450, 15_000, 149_700]) {
			el.scrollTop = at;
			virtual.remeasure();
			const sum = virtual.padTop.value
				+ drawn(virtual) * virtual.stride.value
				+ virtual.padBottom.value;
			expect(sum).toBe(whole);
		}
	});

	it('overscans, so a fast scroll does not show a strip of nothing', async () => {
		const { virtual, el } = rig({ count: 10_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		el.scrollTop = 3000;
		virtual.remeasure();
		// Strictly above the first visible row and strictly below the last.
		expect(virtual.start.value).toBeLessThan(100);
		expect(virtual.end.value).toBeGreaterThan(110);
	});

	it('clamps at both ends rather than asking for rows that are not there', async () => {
		const { virtual, el } = rig({ count: 20, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		expect(virtual.start.value).toBe(0);
		expect(virtual.end.value).toBe(20);

		el.scrollTop = 99_999;
		virtual.remeasure();
		expect(virtual.end.value).toBe(20);
		expect(virtual.start.value).toBeGreaterThanOrEqual(0);
	});

	it('an empty folder is an empty window and no spacers', async () => {
		const { virtual } = rig({ count: 0 });
		await nextTick();
		expect([virtual.start.value, virtual.end.value]).toEqual([0, 0]);
		expect([virtual.padTop.value, virtual.padBottom.value]).toEqual([0, 0]);
	});

	it('shrinks when the folder does, rather than slicing past the end', async () => {
		const { virtual, count } = rig({ count: 10_000 });
		await nextTick();
		count.value = 3;
		await nextTick();
		expect(virtual.end.value).toBe(3);
	});

	/*
		── THE FIRST FRAME, WHICH CANNOT MEASURE ANYTHING ──────────────────────────────
		Measuring a row needs a rendered row and rendering needs the stride, so the first frame
		runs on an estimate. What must NOT happen is an empty window: a list that draws nothing
		looks exactly like an empty folder, and the user has no way to make it draw.
	*/
	it('draws something on the frame before anything is measurable', async () => {
		const { virtual } = rig({ count: 10_000, measurable: false });
		await nextTick();
		expect(drawn(virtual)).toBeGreaterThan(0);
		expect(virtual.stride.value).toBeGreaterThan(0);
	});

	/*
		And a scroller with no height yet — mounted into a window that has not been laid out,
		which is the ordinary case for a hidden tab or a panel opening. The overscan is what
		keeps that from being an empty list; there is no separate fallback, because a sweep
		showed one changed nothing. @see `recompute`.
	*/
	it('and on a scroller that has no height yet', async () => {
		const { virtual } = rig({ count: 10_000, clientHeight: 0 });
		await nextTick();
		expect(drawn(virtual)).toBeGreaterThan(0);
		expect(drawn(virtual)).toBeLessThan(10_000);
	});

	it('measures the row rather than believing the estimate', async () => {
		const { virtual } = rig({ count: 100, rowHeight: 41 });
		await nextTick();
		expect(virtual.stride.value).toBe(41);
		expect(virtual.padBottom.value + virtual.padTop.value
			+ drawn(virtual) * 41).toBe(100 * 41);
	});
});

describe('showing a row that is not rendered', () => {

	it('scrolls down by the least that works', async () => {
		const { virtual, el } = rig({ count: 1_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();

		virtual.show(20); // rows 0-9 are visible; 20 is below
		// Its bottom edge is now the viewport's bottom edge: 21 * 30 - 300.
		expect(el.scrollTop).toBe(330);
	});

	/*
		── AND THE WINDOW MOVES WITH IT, WITHOUT WAITING FOR A SCROLL EVENT ────────────
		A real browser fires one, asynchronously. The keyboard does not wait: `reveal` is
		called and the next keystroke can arrive before the event does, so `show` recomputes
		for itself. Asserted from far away, because the first version of this test asked for a
		row the opening window already contained and would have passed with no window change
		at all.
	*/
	it('and brings a far-off row into the window at once', async () => {
		const { virtual } = rig({ count: 1_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		expect(virtual.end.value).toBeLessThan(900);

		virtual.show(950);
		expect(virtual.start.value).toBeLessThanOrEqual(950);
		expect(virtual.end.value).toBeGreaterThan(950);
	});

	it('and up by the least that works', async () => {
		const { virtual, el } = rig({ count: 1_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		el.scrollTop = 3_000;
		virtual.remeasure();

		virtual.show(50); // above the viewport
		expect(el.scrollTop).toBe(1_500);
	});

	/*
		Which is what makes holding Arrow Down walk the list a row at a time instead of
		re-centring on every press — the behaviour `VobViewport.reveal` argues for with two
		rects, restated here because a row with no element has no rect.
	*/
	it('and not at all for a row already on screen', async () => {
		const { virtual, el } = rig({ count: 1_000, clientHeight: 300, rowHeight: 30 });
		await nextTick();
		el.scrollTop = 600;
		virtual.remeasure();

		virtual.show(25); // 600/30 = 20, so 20-29 are visible
		expect(el.scrollTop).toBe(600);
	});
});
