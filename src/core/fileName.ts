/**
 * @file core/fileName.ts
 * @description Splitting a file name into the part a user is naming and the part they are not.
 *
 * Two places need the same answer and would otherwise disagree: the rename input, which
 * preselects the stem so typing replaces the name and not the extension, and the rename
 * commit, which puts the extension back when the user typed a bare name.
 *
 * ── WHAT COUNTS AS AN EXTENSION ─────────────────────────────────────────────────────
 * A dot, then a letter, then up to nine more letters or digits, at the very end. Narrower than
 * "everything after the last dot" on purpose, because that rule gets ordinary names wrong:
 *
 *   `Std. Piano.ndlpal`   ->  `.ndlpal`     the last dot, and the right answer
 *   `Std. Piano`          ->  none          `. Piano` has a space; it is part of the name
 *   `Version 2.0`         ->  none          `.0` starts with a digit; it is part of the name
 *   `kick.backup`         ->  `.backup`     deliberate, and treated as one
 *   `.ndlpal`             ->  none          a leading dot is a hidden file, not an extension
 *
 * The cost of being wrong in each direction is not symmetric, which is why the rule leans
 * this way: treating a name's tail as an extension loses characters the user typed, while
 * failing to spot a real extension only means the old one is appended and visibly so.
 */

/** A dot, a letter, then up to nine more letters or digits, anchored to the end. */
const EXTENSION = /\.[A-Za-z][A-Za-z0-9]{0,9}$/;

/**
 * Where the extension starts, or -1 when there is not one.
 *
 * Also the length of the stem, which is what the rename input selects to.
 */
export function extensionStart(name: string): number {
	const at = name.search(EXTENSION);
	// `at > 0`, not `at >= 0`: `.ndlpal` on its own is a hidden file whose whole name is
	// `.ndlpal`, and preselecting nothing in it would be a rename box that looks broken.
	return at > 0 ? at : -1;
}

/** The extension including its dot, or the empty string. */
export function extensionOf(name: string): string {
	const at = extensionStart(name);
	return at < 0 ? '' : name.slice(at);
}

/**
 * The typed name with the original's extension put back, when the user dropped it.
 *
 * Greg, having renamed a palette in the browser: *"I renamed a palette and it dropped the
 * ndlpal and icon rendering until I put it back."* The extension is what decides a file's
 * type, its icon and whether anything can read it — and under a scheme where the file name is
 * also the preset's name, renaming is something a user does casually and often.
 *
 * Left alone when the user typed an extension of their own, whether or not it matches: naming
 * something `kick.backup` is a thing people do deliberately, and second-guessing it would be
 * the control lying about what it accepted.
 *
 * @param typed    what the user committed
 * @param original the name before the rename
 */
export function withExtension(typed: string, original: string): string {
	if (extensionStart(typed) >= 0) return typed;
	return `${typed}${extensionOf(original)}`;
}
