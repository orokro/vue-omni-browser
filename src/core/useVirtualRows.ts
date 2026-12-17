/**
 * @file core/useVirtualRows.ts
 * @description Which rows are worth putting in the DOM, and how much empty space to leave.
 *
 * ── THE LIMITATION THIS REMOVES, WHICH FOUR DOCUMENTS NOW NAME ──────────────────────
 * Every view in this library renders every row it is given. Measured on a registry of 11,440
 * items, varying only the number of rows DRAWN: 1 row 63ms, 1,111 rows 310ms, 11,192 rows
 * 4,325ms — about **0.38ms of DOM per row**. That is the whole of three separate lockups Greg
 * reported, and the reason the deep search has a 300-row cap on it at all. @see
 * `the-folder-and-everything-under-it.md` §6, and `VobConfig.searchLimit`.
 *
 * A capped search works around it for searches. Nothing works around it for a folder that
 * genuinely holds thousands of files — opening one with 11,192 in it costs ~4,664ms — and the
 * library window hands VOB the whole library as `:data`.
 *
 * ── WHAT IT IS, WHICH IS ARITHMETIC AND NOT A COMPONENT ─────────────────────────────
 * Given where the scroller is and how tall it is: a half-open range of indices, and the two
 * spacer heights that keep the scrollbar honest about the rows that are not there. The view
 * renders the range and puts the spacers above and below it. Nothing here touches the DOM
 * except to read the scroller and to measure one row.
 *
 * ── THE STRIDE IS MEASURED, NEVER CONFIGURED ────────────────────────────────────────
 * A row's height is `var(--vob-row-height)` plus a border, the icon grid's is a cell plus a
 * margin, and both change with the theme and with the zoom. A number passed in would be wrong
 * the first time somebody restyled the browser — and wrong in the way that is hardest to see,
 * because the list would still draw and would simply stop agreeing with its own scrollbar.
 *
 * Which leaves a chicken and egg: measuring a row needs a rendered row, and rendering needs
 * the stride. So the first frame uses `estimate`, and every frame after it measures. One
 * frame of a slightly wrong window, self-correcting, and never visible — @see `remeasure`,
 * which a view calls when it has reason to think a row changed size.
 *
 * ── AND OVERSCAN IS NOT TIDINESS EITHER ────────────────────────────────────────────
 * A window that is exactly the viewport leaves a strip of nothing at the edge during a fast
 * scroll, because the scroll event lands after the paint. A few rows of margin on each side
 * is what makes it look like a list rather than like a list being assembled.
 */

import { onScopeDispose, ref, watch, type Ref } from 'vue';

/** Rows rendered beyond each edge of the viewport. @see the note above. */
const OVERSCAN = 6;

/**
 * The row height assumed on the very first frame, before one has been measured.
 *
 * Deliberately a plausible row rather than a safe-looking small number: too small and the
 * first frame renders hundreds of rows, which is the cost this file exists to avoid.
 */
const ESTIMATE = 24;

export interface VobVirtualRows {
	/** First index to render. */
	readonly start: Readonly<Ref<number>>;
	/** One past the last index to render. */
	readonly end: Readonly<Ref<number>>;
	/** Pixels of nothing above the rendered rows. */
	readonly padTop: Readonly<Ref<number>>;
	/** Pixels of nothing below them. */
	readonly padBottom: Readonly<Ref<number>>;
	/** The measured distance between one row's top and the next. */
	readonly stride: Readonly<Ref<number>>;
	/**
	 * Scroll so that an index is inside the viewport, by the least scroll that works.
	 *
	 * For a row that is not rendered, which is the one thing a virtual list cannot do by
	 * asking the DOM. @see VobViewport.reveal, the only caller.
	 */
	show: (index: number) => void;
	/** Re-read the scroller and re-measure a row. Safe to call on every render. */
	remeasure: () => void;
}

export function useVirtualRows(
	scroller: Ref<HTMLElement | null>,
	count: Readonly<Ref<number>>,
	/** Any currently rendered row, for measuring. Null before the first paint. */
	sample: () => HTMLElement | null,
): VobVirtualRows {

	const start = ref(0);
	const end = ref(0);
	const padTop = ref(0);
	const padBottom = ref(0);
	const stride = ref(ESTIMATE);

	function measure(): number {
		const row = sample();
		/*
			`offsetHeight` and not two rows' `offsetTop` difference, unlike `useViewport`'s
			stride: that one has to allow for the icon grid's margins and for several cells on
			one line, and this one is told by its caller that the rows are a single column. A
			list view's rows touch, so the height IS the stride. The icon grid will need the
			other sum when it gets here, and it will pass its own `sample`.
		*/
		const seen = row?.offsetHeight ?? 0;
		if (seen > 0) stride.value = seen;
		return stride.value;
	}

	function recompute(): void {
		const el = scroller.value;
		const total = count.value;
		const step = measure();

		if (!el || total === 0) {
			start.value = 0;
			end.value = total;
			padTop.value = 0;
			padBottom.value = 0;
			return;
		}

		/*
			A scroller with no height yet — mounted into a hidden window, or read before
			layout — asks for a window of no visible rows, and the OVERSCAN is what keeps it
			from being empty. Which matters, because a list that renders nothing looks exactly
			like an empty folder.

			There was a `step * 20` fallback here for that, and a sweep showed it changed
			nothing a test could see: the overscan already covers it, and the real recovery is
			the ResizeObserver firing the moment the element has a size. Gone rather than left
			in looking load-bearing.
		*/
		const first = Math.max(0, Math.floor(el.scrollTop / step) - OVERSCAN);
		const visible = Math.ceil(el.clientHeight / step);
		const last = Math.min(total, first + visible + OVERSCAN * 2);

		start.value = first;
		end.value = last;
		padTop.value = first * step;
		/*
			Written as `total * step - last * step` at first, with a note about rounding not
			accumulating. The note was wrong — the two forms are the same number — and a
			mutation sweep said so by leaving the difference undetectable. The obvious form,
			and the invariant it has to satisfy is asserted instead: the two pads plus the
			rendered rows are the folder's full height, at every scroll position.
		*/
		padBottom.value = Math.max(0, (total - last) * step);
	}

	function show(index: number): void {
		const el = scroller.value;
		if (!el) return;
		const step = stride.value;
		const top = index * step;
		const bottom = top + step;

		// The least scroll that works, which is what makes holding Arrow Down walk the list a
		// row at a time rather than re-centring on every press. @see VobViewport.reveal.
		if (top < el.scrollTop) el.scrollTop = top;
		else if (bottom > el.scrollTop + el.clientHeight) {
			el.scrollTop = bottom - el.clientHeight;
		}
		recompute();
	}

	let observer: ResizeObserver | null = null;

	function attach(el: HTMLElement | null): void {
		observer?.disconnect();
		observer = null;
		if (!el) return;
		el.addEventListener('scroll', recompute, { passive: true });
		/*
			A ResizeObserver and not a window `resize` listener: this browser lives in a
			resizable window inside a window manager, and a panel getting wider because a
			sibling collapsed is not a window resize. The element is the thing that changed.
		*/
		if (typeof ResizeObserver !== 'undefined') {
			observer = new ResizeObserver(() => { recompute(); });
			observer.observe(el);
		}
		recompute();
	}

	/*
		── BOTH OF THESE RUN AFTER THE DOM, AND THAT IS NOT A DETAIL ───────────────────
		`flush: 'post'`, because every one of these recomputes needs to MEASURE a row, and a
		watcher that runs before the render is looking at the previous frame's rows — or, on
		the first one and after a navigation, at no rows at all.

		Caught on a page rather than in a test, and it was the exact failure the note at the
		top of this file predicts: the list drew perfectly and quietly kept the 24px estimate,
		so a folder of 11,192 rows 28px tall claimed to be 268,760px instead of 313,376px and
		the last fifteen hundred files could not be scrolled to at all. A scroll fixed it, so
		it only ever looked wrong until you touched it.
	*/
	watch(scroller, (el, old) => {
		if (old) old.removeEventListener('scroll', recompute);
		attach(el);
	}, { immediate: true, flush: 'post' });

	/*
		A folder with fewer rows than the window has to shrink the window, or the view asks for
		items past the end of its own list. `count` is a number and `recompute` does not change
		it, so there is no loop here — which is why this watches the count rather than the
		slice, whose identity changes on every recompute.
	*/
	watch(count, recompute, { flush: 'post' });

	onScopeDispose(() => {
		observer?.disconnect();
		scroller.value?.removeEventListener('scroll', recompute);
	});

	return { start, end, padTop, padBottom, stride, show, remeasure: recompute };
}
