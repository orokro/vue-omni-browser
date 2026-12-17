import { computed, ref } from 'vue';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useKeyboardShortcuts } from '../src/core/useKeyboardShortcuts';
import { useViewport } from '../src/core/useViewport';
import type { VobConfig, VobItem } from '../src/types';

/**
 * The six keys that move through a list, and the one guard they needed.
 *
 * ── WHAT ONLY THIS CAN ANSWER ───────────────────────────────────────────────────────
 * The browser probe presses these against a real list and reads where the selection and the
 * scroll ended up, which is the only way to check that a page is a real screenful. What it
 * cannot do cheaply is the EDGE arithmetic: no selection at all, a cursor on the last row, a
 * page longer than the folder. Those are index sums, and each one of them is an off-by-one
 * away from a key that works everywhere except at the end of the list.
 *
 * ── AND THE SEARCH BOX, WHICH IS A BUG THESE KEYS EXPOSED RATHER THAN CAUSED ────────
 * `isFocusedInContainer` has always answered true for the nav bar's own search input, so
 * Ctrl+A in it has always selected every file instead of the text. Nobody reported it. Nothing
 * would have, until type-ahead made every letter typed into that box jump the list and then
 * vanish before the box could receive it.
 */

const NAMES = ['a.wav', 'b.wav', 'c.wav', 'd.wav', 'e.wav', 'f.wav', 'g.wav', 'h.wav'];

/** Every key the handler is given, as `KeyboardEvent` enough for it to read. */
function press(key: string, extra: Partial<KeyboardEvent> = {}): KeyboardEvent {
	return { key, preventDefault: () => {}, ...extra } as KeyboardEvent;
}

/**
 * The document the composable binds to, stubbed down to what it touches.
 *
 * Captured rather than dispatched through, so a test calls the handler directly and does not
 * depend on an event system this file would otherwise have to implement.
 */
let onKey: (event: KeyboardEvent) => void;
let activeElement: { tagName: string; isContentEditable: boolean } | null;

beforeEach(() => {
	activeElement = null;
	(globalThis as unknown as { document: unknown }).document = {
		get activeElement() { return activeElement; },
		addEventListener: (_name: string, handler: (event: KeyboardEvent) => void) => {
			onKey = handler;
		},
		removeEventListener: () => {},
	};
});

afterEach(() => {
	delete (globalThis as unknown as { document?: unknown }).document;
});

/**
 * A browser with eight items, and a record of everything the keys did to it.
 *
 * `selected` is driven by a real `handleClick` stand-in rather than by the composable's own
 * selection module, so what each test reads is the ID the keyboard ASKED for — which is the
 * thing under test. @see useSelection, whose range semantics are its own subject.
 */
function listOf(config: VobConfig = {}, page = 3) {
	const items: VobItem[] = NAMES.map((name, i) => (
		{ id: `i${i}`, name, type: 'file' } as unknown as VobItem
	));
	const selectedIds = ref(new Set<string>());
	const asked: { id: string; modifier: string }[] = [];
	const revealed: string[] = [];

	const selection = {
		selectedIds,
		selectedItems: computed(() => [] as VobItem[]),
		handleClick: (id: string, modifier: string) => {
			asked.push({ id, modifier });
			selectedIds.value = new Set([id]);
		},
		selectAll: () => {},
		isSelected: () => false,
		clearSelection: () => { selectedIds.value = new Set(); },
	};

	const viewport = {
		...useViewport(),
		// Fixed, because what a screenful MEASURES to is `useViewport`'s subject and what the
		// keys DO with it is this one's. A test that had to lay out eight rows to press Page
		// Down would be testing the measurement twice and the arithmetic not at all.
		pageSize: () => page,
		reveal: (id: string) => { revealed.push(id); },
	};

	useKeyboardShortcuts(
		ref({ contains: () => true } as unknown as HTMLElement),
		/*
			── WHAT IS ON SCREEN IS NOW HANDED IN, WHICH IS THE POINT ──────────────────
			The keys used to build this list themselves out of the engine and the sort-filter,
			and this rig had to stub both well enough for that — which is how it broke twice,
			once when the keys learned about a deep search and once when the pipeline moved.
			A keyboard that is TOLD the list cannot disagree with the view about it, and the
			capped deep search makes that the difference between walking 300 rows and 11,192.
			@see useVisibleItems.
		*/
		{
			items: computed(() => items),
			total: computed(() => items.length),
			capped: computed(() => false),
			childrenOf: () => items,
		},
		{
			getChildren: () => items,
			getItem: (id: string) => items.find((i) => i.id === id),
		} as never,
		{ currentFolderId: computed(() => null), currentPathIds: computed(() => []) } as never,
		selection as never,
		// `copy` is here because Ctrl+C is one of the chords a type-ahead reset test has to
		// press, and a stub that lacks what the handler reaches for is a TypeError rather
		// than a silent pass — which is the point of stubbing it this thinly.
		{ hasClipboard: computed(() => false), copy: () => {} } as never,
		{ renamingId: ref(null) } as never,
		ref(config),
		{} as never,
		() => {},
		(() => ({})) as never,
		viewport as never,
		() => clock,
	);

	/** Put the cursor somewhere, the way a click would. */
	const select = (index: number): void => { selectedIds.value = new Set([`i${index}`]); };

	return { asked, revealed, select, last: () => asked[asked.length - 1] };
}

/** The injectable clock, so the type-ahead's reset window is a number and not a wait. */
let clock = 0;

describe('moving through the list', () => {

	it('starts at the near end when nothing is selected', () => {
		/*
			── NO SELECTION IS A POSITION, AND THE FOUR KEYS SHARE IT ──────────────────
			Treating it as just before the start going forward and just past the end going back
			is what makes Arrow Down land on the first item, Arrow Up on the last, and Page
			Down a page in from the top — all out of the same sum.
		*/
		const down = listOf(); onKey(press('ArrowDown'));
		expect(down.last()!.id).toBe('i0');

		const up = listOf(); onKey(press('ArrowUp'));
		expect(up.last()!.id).toBe('i7');

		const pageDown = listOf(); onKey(press('PageDown'));
		expect(pageDown.last()!.id).toBe('i2');          // a page of three, in from the top

		const pageUp = listOf(); onKey(press('PageUp'));
		expect(pageUp.last()!.id).toBe('i5');            // and in from the bottom
	});

	it('goes to the ends on Home and End', () => {
		const list = listOf();
		list.select(4);
		onKey(press('Home'));
		expect(list.last()!.id).toBe('i0');
		onKey(press('End'));
		expect(list.last()!.id).toBe('i7');
	});

	it('moves a screenful on Page Up and Page Down', () => {
		const list = listOf({}, 3);
		list.select(1);
		onKey(press('PageDown'));
		expect(list.last()!.id).toBe('i4');
		onKey(press('PageUp'));
		expect(list.last()!.id).toBe('i1');
	});

	it('stops at the ends rather than wrapping', () => {
		/*
			Clamped, not wrapped. A Page Down near the bottom lands ON the bottom, which is what
			every list does — and the opposite of the type-ahead's cycle, which wraps because
			coming round again is the whole gesture there. @see typeAheadMatch.
		*/
		const list = listOf({}, 3);
		list.select(7);
		onKey(press('PageDown'));
		expect(list.last()!.id).toBe('i7');
		onKey(press('ArrowDown'));
		expect(list.last()!.id).toBe('i7');

		list.select(0);
		onKey(press('PageUp'));
		expect(list.last()!.id).toBe('i0');
		onKey(press('ArrowUp'));
		expect(list.last()!.id).toBe('i0');
	});

	it('extends rather than replaces when Shift is held', () => {
		const list = listOf();
		list.select(2);
		onKey(press('End', { shiftKey: true }));
		expect(list.last()).toEqual({ id: 'i7', modifier: 'shift' });
	});

	it('brings every item it lands on into view', () => {
		/*
			THE reason `useViewport` exists. There was not a `scrollTop` anywhere in this
			package, so Arrow Down in a long folder moved the selection off the bottom edge and
			left the view exactly where it was.
		*/
		const list = listOf();
		onKey(press('End'));
		onKey(press('Home'));
		onKey(press('PageDown'));
		// Last to first, then a page of three on from there — which is i3 and not i2, because
		// by now there IS a cursor and it is at the top.
		expect(list.revealed).toEqual(['i7', 'i0', 'i3']);
	});
});

describe('typing in the list', () => {

	beforeEach(() => { clock = 0; });

	it('jumps to the first name starting with the letter', () => {
		const list = listOf();
		onKey(press('c'));
		expect(list.last()!.id).toBe('i2');
	});

	it('never extends the selection, whatever Shift is doing', () => {
		// A capital C is how you type a capital C. A list that selected a range because the
		// user reached for Shift would be unusable.
		const list = listOf();
		list.select(0);
		onKey(press('C', { shiftKey: true }));
		expect(list.last()).toEqual({ id: 'i2', modifier: 'none' });
	});

	it('leaves a letter nobody\'s file starts with alone', () => {
		// Not consumed, so a host listening further out still hears it. A key that found
		// nothing has no business swallowing itself.
		const list = listOf();
		onKey(press('z'));
		expect(list.asked).toHaveLength(0);
	});

	it('does not fire on a modified key, including one nothing here claims', () => {
		/*
			── THE READING THAT WAS PASSING FOR THE WRONG REASON ───────────────────────
			This was Ctrl+A, which proves nothing: Select All catches that two branches
			earlier and returns, so the mutation that deleted the type-ahead's own modifier
			guard survived. The chord that matters is one this file does NOT handle — a host's
			Ctrl+Z — because that is the one that would fall all the way through and jump to
			the first file beginning with Z.
		*/
		for (const chord of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
			/*
				── A FRESH LIST PER CHORD, AND THAT IS NOT TIDINESS EITHER ─────────────
				The first version pressed all three at one browser and passed against the
				unguarded code for a second accidental reason: Ctrl+Z left `z` in the buffer,
				so the Ctrl+C after it searched for `zc` and found nothing. Three readings
				that each stand alone, so none of them can be carried by the one before.
			*/
			const list = listOf();
			onKey(press('c', chord));
			expect(list.asked, JSON.stringify(chord)).toHaveLength(0);
		}
	});

	it('is ended by any key that is not more typing', () => {
		/*
			── THE PROBE FOUND THIS, AND IT IS WHAT MAKES THE FEATURE USABLE ───────────
			The buffer used to survive every other key, so `c`, Home, `d` searched for `cd`
			and landed nowhere — which from the user's side is type-ahead simply not working.
			Every file manager resets on a movement key; none of them say so.
		*/
		const list = listOf();
		onKey(press('c'));
		onKey(press('Home'));
		onKey(press('d'));
		expect(list.last()!.id).toBe('i3');
	});

	it('is ended by a Ctrl chord too, not only by a movement key', () => {
		// Ctrl+C means the user has moved on just as plainly as Home does.
		const list = listOf();
		onKey(press('c'));
		onKey(press('c', { ctrlKey: true }));
		onKey(press('d'));
		expect(list.last()!.id).toBe('i3');
	});

	it('uses the host\'s reset window when it set one', () => {
		const list = listOf({ typeAheadMs: 10 });
		onKey(press('c'));
		clock = 100;
		// Past the window, so this is a fresh search for `d` rather than a hunt for `cd`.
		onKey(press('d'));
		expect(list.last()!.id).toBe('i3');
	});
});

describe('a focused text field owns its own keys', () => {

	it('leaves the list alone while the search box has focus', () => {
		/*
			The bug this guard is for predates every key in this file: the search input lives
			inside the container, so `isFocusedInContainer` says yes to it and Ctrl+A has
			always selected the files instead of the text.
		*/
		const list = listOf();
		activeElement = { tagName: 'INPUT', isContentEditable: false };
		onKey(press('c'));
		onKey(press('End'));
		expect(list.asked).toHaveLength(0);
	});

	it('still lets Escape through', () => {
		// The one key that means "whatever is going on, stop", and the branch it reaches is a
		// rename that needs cancelling.
		const list = listOf();
		list.select(3);
		activeElement = { tagName: 'INPUT', isContentEditable: false };
		onKey(press('Escape'));
		expect(list.last()).toBeUndefined();
	});

	it('counts a contenteditable, not just an input', () => {
		const list = listOf();
		activeElement = { tagName: 'DIV', isContentEditable: true };
		onKey(press('c'));
		expect(list.asked).toHaveLength(0);
	});
});
