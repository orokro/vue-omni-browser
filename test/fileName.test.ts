import { describe, expect, it } from 'vitest';
import { extensionOf, extensionStart, withExtension } from '../src/core/fileName';

/**
 * Telling a file's name from its type.
 *
 * ── WHY THIS IS ITS OWN MODULE WITH ITS OWN TESTS ───────────────────────────────────
 * Two features depend on getting the same answer, and they fail differently when it is wrong.
 * The rename input preselects the stem, so a bad split silently loses characters the moment
 * the user types. The commit puts the extension back, so a bad split produces a file nothing
 * can read — Greg: *"I renamed a palette and it dropped the ndlpal and icon rendering until I
 * put it back."*
 *
 * "Everything after the last dot" is the obvious rule and is wrong for ordinary names, which
 * is what most of these cases are about.
 */

describe('finding the extension', () => {
	it('finds an ordinary one', () => {
		expect(extensionOf('warm.ndlpal')).toBe('.ndlpal');
		expect(extensionOf('kick.wav')).toBe('.wav');
		expect(extensionOf('bank.sf2')).toBe('.sf2');
	});

	it('takes the last dot, so a dotted name keeps its dots', () => {
		expect(extensionOf('Std. Piano.ndlpal')).toBe('.ndlpal');
		expect(extensionStart('Std. Piano.ndlpal')).toBe('Std. Piano'.length);
	});

	/**
	 * ── THE CASES "AFTER THE LAST DOT" GETS WRONG ──────────────────────────────────
	 * Both are names a user would actually type, and in both the tail is part of the name.
	 * Treating it as an extension would preselect too little and then append a second one.
	 */
	it('is not fooled by a dot inside a name', () => {
		expect(extensionOf('Std. Piano')).toBe('');
		expect(extensionOf('Mixolydian ♭6. draft')).toBe('');
	});

	it('is not fooled by a version number', () => {
		expect(extensionOf('Version 2.0')).toBe('');
		expect(extensionOf('warm.2')).toBe('');
	});

	it('treats a leading dot as a hidden file, not an extension', () => {
		// Preselecting nothing in `.ndlpal` would be a rename box that looks broken.
		expect(extensionOf('.ndlpal')).toBe('');
		expect(extensionStart('.ndlpal')).toBe(-1);
	});

	it('says there is none rather than throwing', () => {
		expect(extensionOf('')).toBe('');
		expect(extensionOf('README')).toBe('');
		expect(extensionStart('README')).toBe(-1);
	});

	it('refuses something far too long to be one', () => {
		// Ten characters is already generous; past that it is a sentence with a dot in it.
		expect(extensionOf('mix.finalversionforreal')).toBe('');
	});
});

describe('putting the extension back', () => {
	it('restores it when the user typed a bare name', () => {
		expect(withExtension('cool', 'New Palette (2).ndlpal')).toBe('cool.ndlpal');
		expect(withExtension('Hijaz', 'New Scale.ndlscl')).toBe('Hijaz.ndlscl');
	});

	it('leaves a name that already has one alone, matching or not', () => {
		// Naming something `kick.backup` is deliberate, and overriding it would be the control
		// lying about what it accepted.
		expect(withExtension('cool.ndlpal', 'warm.ndlpal')).toBe('cool.ndlpal');
		expect(withExtension('kick.backup', 'kick.wav')).toBe('kick.backup');
	});

	it('restores it onto a name that merely contains a dot', () => {
		expect(withExtension('Std. Piano', 'Default.ndlpal')).toBe('Std. Piano.ndlpal');
		expect(withExtension('Version 2.0', 'warm.ndlpal')).toBe('Version 2.0.ndlpal');
	});

	it('does nothing when the original had none', () => {
		// A browser whose items are not files at all is unaffected by any of this.
		expect(withExtension('renamed', 'original')).toBe('renamed');
	});

	it('round-trips a rename that changes nothing', () => {
		for (const name of ['warm.ndlpal', 'Std. Piano.ndlscl', 'README', '.ndlpal']) {
			expect(withExtension(name, name), name).toBe(name);
		}
	});

	/**
	 * The stem the input preselects and the extension the commit restores have to be the two
	 * halves of one name, or selecting-all-and-typing would produce something unexpected.
	 */
	it('agrees with what the input preselects', () => {
		for (const name of ['warm.ndlpal', 'Std. Piano.ndlpal', 'Version 2.0', 'README']) {
			const at = extensionStart(name);
			const stem = at < 0 ? name : name.slice(0, at);
			expect(withExtension(stem, name), name).toBe(name);
		}
	});
});
