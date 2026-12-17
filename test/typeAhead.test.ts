import { describe, expect, it } from 'vitest';
import {
	TYPE_AHEAD_IDLE, TYPE_AHEAD_MS,
	isTypeAheadKey, isTypeAheadRepeat, typeAheadMatch, typeAheadPush, typeAheadTarget,
} from '../src/core/typeAhead';

/**
 * Jump-to-name as you type.
 *
 * ── WHAT IS WORTH TESTING, AND WHY IT IS THESE AND NOT THE KEY HANDLER ──────────────
 * The keyboard half of this is three lines: take the key, push it on the buffer, select what
 * comes back. The RULE is where it can go wrong, and the rule is entirely about a string, a
 * clock reading and a list of names — so it is a plain function and this file is node.
 *
 * Greg's description is the specification and each clause is a test below: *"if I type s, the
 * first type with 's' in the list is selected. but if I type 'so' quickly enough, then it will
 * goto a file that starts with 'so' but if I wait long enough between 's' and 'o' then instead
 * 'o' would goto the first file with 'o'."*
 */

const NAMES = [
	'Alpha.wav', 'Sine.wav', 'Snare.wav', 'Song one.ndl', 'Song two.ndl', 'Oboe.sf2',
];

describe('what counts as typing', () => {

	it('takes a character and not a key name', () => {
		/*
			`KeyboardEvent.key` is the character for anything printable and a WORD for anything
			else, so a length of one is the whole test — and it stays right for keyboards this
			library has never seen, which a list of key names would not.
		*/
		expect(isTypeAheadKey('a', false)).toBe(true);
		expect(isTypeAheadKey('7', false)).toBe(true);
		expect(isTypeAheadKey('é', false)).toBe(true);
		expect(isTypeAheadKey('ArrowDown', false)).toBe(false);
		expect(isTypeAheadKey('Shift', false)).toBe(false);
		expect(isTypeAheadKey('F2', false)).toBe(false);
	});

	it('lets a space continue a search but never start one', () => {
		// A bare space in a list is a scroll or a toggle in most applications, and claiming it
		// would take that away from every host. Inside a name it is an ordinary character,
		// because files are called `Song one.ndl`.
		expect(isTypeAheadKey(' ', false)).toBe(false);
		expect(isTypeAheadKey(' ', true)).toBe(true);
	});
});

describe('the rolling buffer', () => {

	it('grows while the keys keep coming', () => {
		const first = typeAheadPush(TYPE_AHEAD_IDLE, 's', 1000);
		const second = typeAheadPush(first, 'o', 1200);
		expect(first.text).toBe('s');
		expect(second.text).toBe('so');
	});

	it('starts again after a pause', () => {
		// Greg's own case: the same two keys, slowly, are two searches rather than one word.
		const first = typeAheadPush(TYPE_AHEAD_IDLE, 's', 1000);
		const later = typeAheadPush(first, 'o', 1000 + TYPE_AHEAD_MS + 1);
		expect(later.text).toBe('o');
	});

	it('keeps the buffer at exactly the reset window', () => {
		// The boundary, because `>` and `>=` are the same code and opposite behaviours, and
		// the one that drops a key the user typed in time is the one that feels broken.
		const first = typeAheadPush(TYPE_AHEAD_IDLE, 's', 1000);
		const edge = typeAheadPush(first, 'o', 1000 + TYPE_AHEAD_MS);
		expect(edge.text).toBe('so');
	});

	it('lower-cases what it stores, so a shifted letter searches the same', () => {
		// Holding Shift to reach a capital must not be a different search from not holding it.
		expect(typeAheadPush(TYPE_AHEAD_IDLE, 'S', 0).text).toBe('s');
	});
});

describe('finding the name', () => {

	it('matches the start of a name, not the middle of one', () => {
		// `Oboe` and not `Song one` for `o`: a prefix is what a list jump means, and a
		// substring search would land on whatever happened to be highest in the sort.
		expect(typeAheadMatch(NAMES, 'o')).toBe(5);
	});

	it('is case-insensitive about the names as well as the keys', () => {
		expect(typeAheadMatch(NAMES, 'alpha')).toBe(0);
	});

	it('wraps, because a cycle has to come round', () => {
		// Starting past the last S, the next one is the first again. A search that stopped at
		// the bottom would turn a held key into nothing happening.
		expect(typeAheadMatch(NAMES, 's', 5)).toBe(1);
	});

	it('answers -1 rather than guessing when nothing starts that way', () => {
		expect(typeAheadMatch(NAMES, 'z')).toBe(-1);
		expect(typeAheadMatch(NAMES, '')).toBe(-1);
		expect(typeAheadMatch([], 'a')).toBe(-1);
	});
});

describe('a repeated letter cycles', () => {

	it('recognises one character pressed over and over', () => {
		expect(isTypeAheadRepeat('s')).toBe(true);
		expect(isTypeAheadRepeat('sss')).toBe(true);
		expect(isTypeAheadRepeat('so')).toBe(false);
		expect(isTypeAheadRepeat('')).toBe(false);
	});

	it('walks the S names instead of searching for "sss"', () => {
		/*
			The rule every OS list has and nobody knows they use. Without it the second `s`
			searches for `ss`, finds nothing, and the key reads as broken — which is worse than
			the feature being absent, because the first press worked.
		*/
		let state = typeAheadPush(TYPE_AHEAD_IDLE, 's', 0);
		let at = typeAheadTarget(NAMES, -1, state);
		expect(at).toBe(1);                                  // Sine

		state = typeAheadPush(state, 's', 100);
		at = typeAheadTarget(NAMES, at, state);
		expect(at).toBe(2);                                  // Snare

		state = typeAheadPush(state, 's', 200);
		at = typeAheadTarget(NAMES, at, state);
		expect(at).toBe(3);                                  // Song one

		state = typeAheadPush(state, 's', 300);
		at = typeAheadTarget(NAMES, at, state);
		expect(at).toBe(4);                                  // Song two

		state = typeAheadPush(state, 's', 400);
		at = typeAheadTarget(NAMES, at, state);
		expect(at).toBe(1);                                  // round again
	});

	it('spells rather than cycles the moment a second letter differs', () => {
		/*
			── THE ONE ASYMMETRY, AND WHY IT IS NOT TIDINESS ───────────────────────────
			A repeat steps on from the cursor. A growing buffer must NOT, because the thing
			being spelled may well be the item already selected — here `s` lands on `Sine` and
			then `so` has to reach `Song one`, which is forward, but `sn` has to reach `Snare`,
			which is one step and would be skipped by a search that started past the cursor.
		*/
		let state = typeAheadPush(TYPE_AHEAD_IDLE, 's', 0);
		const first = typeAheadTarget(NAMES, -1, state);
		expect(first).toBe(1);

		state = typeAheadPush(state, 'n', 100);
		expect(typeAheadTarget(NAMES, first, state)).toBe(2); // Snare, not skipped
	});

	it('finds the item the cursor is already on when the buffer is spelling it', () => {
		// The case the asymmetry above exists for, stated on its own: the selection is on
		// `Song one` and `son` must stay there rather than moving to `Song two`.
		const state = { text: 'son', at: 0 };
		expect(typeAheadTarget(NAMES, 3, state)).toBe(3);
	});
});
