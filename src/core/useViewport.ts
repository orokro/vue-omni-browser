/**
 * @file core/useViewport.ts
 * @description What the keyboard needs to know about the view it is moving through.
 *
 * ── WHY THIS EXISTS: THE KEYBOARD COULD MOVE THE SELECTION BUT NOT THE VIEW ─────────
 * `useKeyboardShortcuts` has always walked the item list with the arrow keys, and nothing in
 * this library has ever scrolled. In a folder that fits on screen nobody notices; in one that
 * does not, Arrow Down moves the selection off the bottom edge and the browser sits still.
 * There was not a single `scrollTop` or `scrollIntoView` anywhere in the package.
 *
 * Page Up and Page Down make that unavoidable rather than merely untidy, because *a page* is
 * not a number this library can know. It is the scroller's height divided by a row's, times
 * however many items sit side by side — three different facts, all of them in the DOM, none of
 * them in the item list.
 *
 * ── SO THE ACTIVE VIEW REGISTERS, AND THE KEYBOARD ASKS ─────────────────────────────
 * One object, provided alongside the other state. Each view hands it the element that scrolls
 * and a lookup from item id to row element — both of which every view already keeps, for box
 * selection — and the keyboard asks it two questions: how big is a page, and please show me
 * this item.
 *
 * The alternative was a `querySelector` for a list of class names inside the keyboard handler.
 * It would work today, inside a library that owns those class names, and it would break the
 * first time a view's markup changed without the keyboard knowing. Registration is the same
 * information with the dependency pointing the right way.
 *
 * ── AND IT MEASURES RATHER THAN ASSUMING ────────────────────────────────────────────
 * Nothing here is told a row height or a column count. Both are read off the elements that are
 * on screen, which is what makes one implementation serve the list, the tree and the icon grid:
 * a list is a grid one column wide, and the arithmetic does not need to know which it has.
 *
 * Injection key: VOB_VIEWPORT_KEY
 */

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

/**
 * What a view that does not render all its rows has to tell this one.
 *
 * ── BOTH METHODS EXIST BECAUSE `rowFor` CAN ANSWER NULL FOR A REAL ROW ──────────────
 * Which was never possible before: a row's element was missing only if the item was gone. In a
 * virtual list most of the folder has no element at any moment, and the two things this file
 * does both assumed otherwise — `pageSize` looks for the first rows in display order and
 * `reveal` does nothing at all when it cannot find one.
 *
 * A view that registers neither behaves exactly as it did. @see ListView, the first that does.
 */
export interface VobViewportVirtual {
	/**
	 * The row elements on screen right now, in display order.
	 *
	 * Because `pageSize` cannot find them by walking ids: it would call `rowFor` for every id
	 * before the window and get null for each, and in a folder of eleven thousand that is the
	 * whole list scanned to measure two rows.
	 */
	rendered: () => HTMLElement[];
	/**
	 * Scroll an item into the viewport, for one with no element to scroll to.
	 *
	 * The view owns this rather than taking an index from here, because it is the view that
	 * knows what order its own rows are in.
	 */
	show: (id: string) => void;
}

export interface VobViewport {
	/**
	 * The active view declares what it scrolls and how to find a row.
	 *
	 * Called on mount and again with `(null, …)` on unmount, so a view that is being torn down
	 * does not leave a detached element behind for the next one's keys to scroll.
	 */
	register: (
		scroller: HTMLElement | null,
		rowFor: (id: string) => HTMLElement | null,
		virtual?: VobViewportVirtual | null,
	) => void;

	/**
	 * How many items one screenful holds, at least 1.
	 *
	 * @param ids - the visible items in display order, which is where the measuring elements
	 *   are found. Measured per call rather than cached: a row's height changes with the icon
	 *   zoom, the view mode and the theme, and a cached page size would be wrong in exactly the
	 *   moment somebody had just changed one of those.
	 */
	pageSize: (ids: readonly string[]) => number;

	/** Scroll an item into view, the shortest way, or do nothing if it is already there. */
	reveal: (id: string) => void;
}

// ----------------------------------------------------------------
// Constants
// ----------------------------------------------------------------

/**
 * The page size for a view that registered nothing, or whose rows are not on screen yet.
 *
 * A guess, and it is only ever reached when the real measurement is impossible — a view that
 * has not mounted, an empty folder, a test environment with no layout. Ten is the number of
 * rows a small list shows, so a Page Down under those conditions moves by a plausible amount
 * rather than by one item or by the whole folder.
 */
const FALLBACK_PAGE = 10;

// ----------------------------------------------------------------
// Composable
// ----------------------------------------------------------------

export function useViewport(): VobViewport {

	let scroller: HTMLElement | null = null;
	let rowFor: (id: string) => HTMLElement | null = () => null;
	let virtual: VobViewportVirtual | null = null;

	function register(
		element: HTMLElement | null,
		lookup: (id: string) => HTMLElement | null,
		rows: VobViewportVirtual | null = null,
	): void {
		scroller = element;
		rowFor = lookup;
		virtual = rows;
	}

	/**
	 * The first few row elements that actually exist, in display order.
	 *
	 * Bounded, because the only thing the measurements below need is the top of the list: a row
	 * stride and a column count are both answered by the first two rows' worth. Walking a
	 * thousand-item folder to learn the same two numbers would make every Page Down a thousand
	 * `offsetTop` reads, each of which can force layout.
	 */
	function leading(ids: readonly string[]): HTMLElement[] {
		// A virtual view hands over what it has rendered, because walking ids to find it would
		// mean one lookup per row before the window. @see VobViewportVirtual.rendered.
		if (virtual) return virtual.rendered().slice(0, 64);

		const out: HTMLElement[] = [];
		for (const id of ids) {
			const el = rowFor(id);
			if (el) out.push(el);
			if (out.length >= 64) break;
		}
		return out;
	}

	function pageSize(ids: readonly string[]): number {
		if (!scroller) return FALLBACK_PAGE;
		const els = leading(ids);
		if (els.length === 0) return FALLBACK_PAGE;

		const first = els[0]!.offsetTop;

		/*
			── COLUMNS, COUNTED RATHER THAN CONFIGURED ─────────────────────────────────
			Everything sharing the first row's `offsetTop` is on the first row. For a list that
			is one element and the answer is 1; for the icon grid it is however many fitted,
			which changes with the window and with the zoom and is therefore not a number this
			file could have been given.
		*/
		let columns = 0;
		for (const el of els) {
			if (el.offsetTop !== first) break;
			columns++;
		}

		/*
			── THE STRIDE IS THE GAP BETWEEN ROWS, NOT A ROW'S HEIGHT ──────────────────
			`offsetHeight` would ignore the margin between cells, which the icon grid has, and
			would therefore claim more rows fit than do. The difference between two rows'
			`offsetTop` includes whatever is between them, by construction.
		*/
		const nextRow = els.find((el) => el.offsetTop > first);
		const stride = nextRow ? nextRow.offsetTop - first : els[0]!.offsetHeight;
		if (!(stride > 0)) return FALLBACK_PAGE;

		const rows = Math.floor(scroller.clientHeight / stride);
		// At least one row, so a scroller shorter than a single row still moves. A Page Down
		// that does nothing is indistinguishable from a key that is not bound.
		return Math.max(1, rows) * Math.max(1, columns);
	}

	function reveal(id: string): void {
		const el = rowFor(id);
		/*
			── A ROW WITH NO ELEMENT IS NOT NECESSARILY A ROW THAT IS GONE ─────────────
			In a virtual list it is the ordinary case: Arrow Down past the bottom of the window
			moves the selection onto a row that does not exist yet, and the rect arithmetic
			below has nothing to work with. Doing nothing there is a key that appears not to
			work — the selection moves and the view sits still.

			So the view is asked to scroll it into existence. It lands inside the viewport by
			the same "least scroll that works" rule, computed from the stride rather than from
			two rects. @see useVirtualRows.show.
		*/
		if (!el) { virtual?.show(id); return; }
		if (!scroller) return;

		/*
			── RECTS, NOT `scrollIntoView` ─────────────────────────────────────────────
			`scrollIntoView` scrolls every scrollable ancestor, which in a browser embedded in
			a host page means the host scrolls too — a file list keeping its own selection
			visible has no business moving the document around it. `block: 'nearest'` fixes the
			amount and not the reach.

			Two rects and a delta also give the one behaviour an OS list has and the options
			object cannot express: move by the least that works, so holding Arrow Down walks
			the list a row at a time instead of re-centring on every press.
		*/
		const view = scroller.getBoundingClientRect();
		const row = el.getBoundingClientRect();

		if (row.top < view.top) scroller.scrollTop -= view.top - row.top;
		else if (row.bottom > view.bottom) scroller.scrollTop += row.bottom - view.bottom;
	}

	return { register, pageSize, reveal };
}
