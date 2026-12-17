/**
 * @file i18n.ts
 * @description The seam a host can translate this library through, and the default that
 * means it never has to.
 *
 * ── THE ENGLISH STRING IS THE KEY ───────────────────────────────────────────────────
 * `t('Add a window')`, not `t('winmgr.addWindow')`. Which looks like the lazier of the two and
 * is the only one that works for a PUBLISHED library: the default translator resolves the
 * source text as written, so a consumer who provides nothing gets exactly the text in the
 * template — no catalogue to ship and nothing to configure.
 *
 * A key-based scheme would hand that consumer `winmgr.addWindow` in their interface unless
 * they also shipped a catalogue, which makes translation a requirement rather than an option.
 * This is the model `gettext` has used for thirty years and for this reason.
 *
 * What it costs is CONTEXT: two senses of "Open" are one key, and editing the English edits
 * the key. Both are real and neither is worth a catalogue in every consumer. The host can
 * disambiguate by passing a different string.
 *
 * ── A MESSAGE IS WRITTEN, NOT ASSEMBLED, SO THE TEXT CARRIES TWO CONVENTIONS ────────
 * A string with a hole in it and a string that counts something are the two places a caller
 * is tempted to build a sentence with `+` or a ternary, which is the one i18n defect that
 * cannot be fixed downstream — the pieces reach the translator as fragments and the order is
 * frozen by the code. So both are written INTO the message and resolved here:
 *
 *     t('Zoom: {percent}%', { percent })          →  'Zoom: 80%'
 *     t('{n} clip | {n} clips', { n })            →  '2 clips'
 *
 * `{name}` is substituted from `params`. `|` separates plural forms, picked by `params.n` —
 * `n` names the count by convention, so one number is both the value and the selector and a
 * caller cannot pass one without the other.
 *
 * The forms written in the source are ENGLISH's two. A language with three or four writes
 * that many in its own entry, in its own order, and the host's resolver picks between them
 * with `Intl.PluralRules`; this file's default only has to be right for the English it ships
 * with, which is why the rule below is `n === 1` rather than a locale lookup the library has
 * no locale for.
 *
 * ── A STRING INJECTION KEY, SO FOUR PACKAGES CAN AGREE WITHOUT A DEPENDENCY ─────────
 * A `Symbol()` would be unique per package, so a host would have to provide the same
 * translator four times under four different keys. A plain string is global, which is the
 * whole point: one `provide(T_KEY, …)` at an application's root reaches every library in the
 * tree that looks for it.
 *
 * ── AND THIS FILE IS DUPLICATED, ON PURPOSE ─────────────────────────────────────────
 * The same file lives in `vue-win-mgr`, `vue-omni-browser`, `vue3-node-widgets`, `shell` and
 * `editor`. They cannot share it: the three published ones ship standalone with `vue` as
 * their only peer dependency, and a common package would be exactly the dependency the seam
 * exists to avoid.
 *
 * The part that must not drift is `T_KEY` — five copies that disagree is a host providing a
 * translator that four of them never see, silently, in English. `libraryI18n.test.ts` holds
 * the five files identical.
 */
import { inject } from 'vue';

/**
 * The injection key, as a plain string so independent packages resolve the same one.
 *
 * Namespaced rather than `'t'`: a host's own `provide('t', …)` meaning something else would
 * otherwise be handed to every library in the tree.
 */
export const T_KEY = 'i18n:translate';

/** What a host provides. `params` fills `{name}` holes and `params.n` picks a plural form. */
export type Translate = (text: string, params?: Record<string, unknown>) => string;

/**
 * Pick one of a message's `|`-separated plural forms.
 *
 * English's rule, because English is what this file ships. A message with no `|`, or a call
 * with no `n`, comes back untouched — so a lone `|` in ordinary prose is not mangled by a
 * caller who passed no count.
 */
function pluralForm(text: string, n: unknown): string {
	if (typeof n !== 'number' || !text.includes('|')) return text;
	const forms = text.split('|').map((form) => form.trim());
	/*
		`Math.abs`, because CLDR's English `one` is "one integer digit and no fraction" and
		reads the ABSOLUTE value: −1 is `one`, and "−1 beat" is what English says. Written out
		rather than `n === 1` so that this default and a host asking `Intl.PluralRules` agree
		about a negative count — which is not a corner case here, it is half of every delta a
		transform readout prints.
	*/
	return (Math.abs(n) === 1 ? forms[0] : forms[forms.length - 1]) ?? text;
}

/** `{name}` → `params.name`. A hole with nothing to fill it is left as written, visibly. */
function interpolate(text: string, params?: Record<string, unknown>): string {
	if (!params) return text;
	return text.replace(/\{(\w+)\}/g, (whole, name: string) => (
		name in params ? String(params[name]) : whole
	));
}

/**
 * The default: the source text, resolved.
 *
 * Not a no-op — it is the contract. A consumer who provides nothing has a library that reads
 * as its templates are written, which is what makes adding the seam a non-breaking change.
 * That is why the two conventions above are implemented HERE as well as in a host's
 * resolver: a default that handed back `Zoom: {percent}%` would have made passing a value a
 * breaking change for every consumer who never asked for translation.
 */
export const identityTranslate: Translate = (text, params) => (
	interpolate(pluralForm(text, params?.n), params)
);

/**
 * The translator for this tree.
 *
 * Call it in `setup`. The result is captured once, which is correct for a host that resolves
 * its language at start-up; a host that switches live would provide a function that reads its
 * own reactive locale, and this still works because the function is called per render.
 *
 * ── AND THE `?? identityTranslate` IS NOT BELT AND BRACES ───────────────────────────
 * `inject` IGNORES its default when there is no active component instance: Vue warns and
 * returns `undefined`, rather than falling back to what the second argument says. So a
 * composable of ours called outside `setup` — which a consumer may perfectly well do, and
 * which our own tests do — hands back `undefined` and the first label throws `t is not a
 * function`.
 *
 * That is the one failure this whole file exists to make impossible: a library that reads as
 * its templates are written for a consumer who provides nothing. `useContextMenu` found it by
 * being a composable rather than a component, which is why the default is spelled twice.
 */
export function useT(): Translate {
	return inject<Translate>(T_KEY, identityTranslate) ?? identityTranslate;
}
