/**
 * @file core/typeAhead.ts
 * @description Jump-to-name as you type: the rule every file manager has and nobody documents.
 *
 * Type `s` in a focused list and the first item beginning with S is selected. Type `o` straight
 * after and you land on the first item beginning with `so`. Wait a moment and type `o`, and it
 * is a fresh search for O — because the pause is what says the two keys were separate thoughts.
 *
 * ── PLAIN FUNCTIONS, BECAUSE THE RULE IS WHAT IS WORTH TESTING ──────────────────────
 * Everything here is arithmetic over a string, a clock reading and a list of names: no DOM, no
 * keyboard event, no component. The part that can go wrong is the rule — when the buffer
 * resets, which item a repeat lands on, what happens at the end of the list — and that is
 * exactly the part a test can state without a browser in the room.
 *
 * The caller owns the state. Two values, handed back in and returned out, so the composable
 * that holds them is a dozen lines and this file has no lifetime of its own.
 */

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

/** The buffer, and when its last key arrived. */
export interface TypeAheadState {
	/** What has been typed so far, lower case. Empty when nothing is in flight. */
	readonly text: string;
	/** The clock reading at the last keystroke, in milliseconds. */
	readonly at: number;
}

/** A state with nothing in flight. */
export const TYPE_AHEAD_IDLE: TypeAheadState = Object.freeze({ text: '', at: 0 });

/**
 * How long a buffer survives without a keystroke, in milliseconds.
 *
 * Windows Explorer uses one second and macOS's Finder about three quarters of one; this sits
 * between them. The number is a judgement about typing speed rather than a measurement, and it
 * is here as a constant so a host that disagrees has something to point at — @see
 * `VobConfig.typeAheadMs`.
 */
export const TYPE_AHEAD_MS = 850;

// ----------------------------------------------------------------
// The buffer
// ----------------------------------------------------------------

/**
 * Whether a key is one that types rather than one that commands.
 *
 * `KeyboardEvent.key` is the CHARACTER for anything printable and a WORD for everything else —
 * `a`, `7` and `é` against `ArrowDown`, `Shift`, `F2`. So a length of one is the whole test,
 * and it needs no list of key names to stay correct as keyboards differ.
 *
 * A space is printable and is deliberately not a starter: in a list, a bare space is a scroll
 * or a toggle in most applications, and claiming it would take that away from every host at
 * once. Inside a buffer it is an ordinary character, because files are called `my song.wav`.
 */
export function isTypeAheadKey(key: string, buffering: boolean): boolean {
	if (key.length !== 1) return false;
	if (key === ' ') return buffering;
	return true;
}

/**
 * The buffer after a keystroke.
 *
 * @param state - the buffer as it stands
 * @param key   - the character typed, in whatever case it arrived
 * @param now   - the clock, in milliseconds
 * @param resetMs - how long a buffer survives idle
 */
export function typeAheadPush(
	state: TypeAheadState, key: string, now: number, resetMs: number = TYPE_AHEAD_MS,
): TypeAheadState {
	const stale = state.text === '' || now - state.at > resetMs;
	const ch = key.toLowerCase();
	return { text: stale ? ch : state.text + ch, at: now };
}

/**
 * Whether this buffer is one character pressed over and over.
 *
 * ── THE ONE RULE EVERYBODY USES AND NOBODY KNOWS THEY USE ───────────────────────────
 * Pressing `s` four times in a folder of S names walks through them; it does not search for
 * `ssss` and give up. Every OS list does this, which is why its absence reads as the feature
 * being broken rather than missing.
 *
 * A single character counts as a repeat too, so the FIRST `s` and the second behave the same
 * way — both step forward from where the selection is. @see typeAheadMatch's `from`.
 */
export function isTypeAheadRepeat(text: string): boolean {
	if (text.length === 0) return false;
	for (const ch of text) if (ch !== text[0]) return false;
	return true;
}

// ----------------------------------------------------------------
// The search
// ----------------------------------------------------------------

/**
 * The index of the first name starting with `needle`, searching from `from` and wrapping.
 *
 * ── WRAPPING, BECAUSE THE LIST IS A RING WHEN YOU ARE CYCLING ───────────────────────
 * The last S in a folder has to lead back to the first one; a cycle that stops at the bottom
 * is a cycle that silently becomes "nothing happens" for the person holding the key down.
 *
 * @param names  - the visible items' names, in display order
 * @param needle - what to match, lower case; an empty needle matches nothing
 * @param from   - where to start. Out-of-range values are taken modulo the list, so a caller
 *                 can pass "the item after the selected one" without checking whether the
 *                 selected one was last.
 * @returns the index, or -1 when nothing matches
 */
export function typeAheadMatch(
	names: readonly string[], needle: string, from = 0,
): number {
	if (needle === '' || names.length === 0) return -1;
	const start = ((from % names.length) + names.length) % names.length;
	for (let step = 0; step < names.length; step++) {
		const at = (start + step) % names.length;
		if (names[at]!.toLowerCase().startsWith(needle)) return at;
	}
	return -1;
}

/**
 * Where a keystroke should land, given everything above.
 *
 * The whole rule in one function, so the composable has one call and the test has one subject.
 *
 * @param names   - the visible items' names, in display order
 * @param cursor  - the index the selection is on now, or -1 for none
 * @param state   - the buffer AFTER the keystroke. @see typeAheadPush.
 * @returns the index to select, or -1 when nothing matches
 */
export function typeAheadTarget(
	names: readonly string[], cursor: number, state: TypeAheadState,
): number {
	const repeat = isTypeAheadRepeat(state.text);
	/*
		A repeat steps on from where you are; a growing buffer searches from the top.

		The difference matters and it is not symmetry for its own sake. `s`, `s` has to move —
		that is the cycle. `s`, `o` must NOT move on from the S it found, because the thing the
		user is spelling is `so` and the first `so` in the folder may well be the item already
		selected; starting the search one past it would skip the answer.
	*/
	const from = repeat ? cursor + 1 : 0;
	return typeAheadMatch(names, repeat ? state.text[0]! : state.text, from);
}
