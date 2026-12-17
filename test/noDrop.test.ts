import { describe, expect, it } from 'vitest';
import { createApp, ref } from 'vue';
import { useDragDrop } from '../src/core/useDragDrop';
import type { VobConfig, VobItem } from '../src/types';

/*
	noDrop.test.ts
	--------------

	Which targets will take a drop, which is the question `dropzoneOpts` answers.

	── IT ANSWERED IT IN TWO AND A HALF WAYS, AND ONE WAS MISSING ──────────────────────
	`readOnly` turns every zone off, a row whose type has no children is refused, and `noDrop` —
	declared in `VobItem`, documented as *"drops onto this item are rejected by `dragDrop`'s
	dropzone validators"* — did nothing at all. The last declared-and-unread prop in this
	library. @see useDragDrop's `dropzoneOpts`.

	── THROUGH THE REAL COMPOSABLE, NOT A COPY OF ITS RULE ─────────────────────────────
	`dropzoneOpts` takes two shapes of target — a row arrives as an item, the body of an opened
	folder arrives as a bare id — and the interesting half of the bug is that a rule written for
	one of them locks a folder from the outside and leaves it open from the inside. A test over
	an extracted predicate could not have told those apart, because the shape IS the case.

	So the real composable, with the smallest engine that answers the three things this path
	asks: what a type is, and what an item is.
*/

/** A dropzone's options, as the directive would receive them. */
type Opts = { keys?: string; ctx?: { folderId: string | null } };

const item = (over: Partial<VobItem>): VobItem => ({
	id: 'x', name: 'x', type: 'file', parentId: null, ...over,
} as VobItem);

/**
 * Enough engine for `dropzoneOpts`.
 *
 * `folder` has children and `file` does not, which is the one fact the first branch reads.
 * Everything beyond that is only touched inside `validate` and `onDropped`, neither of which
 * runs until a drag is in flight.
 */
function fixture(items: readonly VobItem[], config: Partial<VobConfig> = {}) {
	const engine = {
		getTypeDefinition: (type: string) => ({ hasChildren: type === 'folder' }),
		getItem: (id: string) => items.find((i) => i.id === id),
		registry: ref(new Map()),
		getChildren: () => [],
	} as never;

	/*
		── INSIDE AN APP CONTEXT, BECAUSE THE COMPOSABLE INJECTS ────────────────────────
		`usePNPDragging` is an `inject`, which outside a `setup` returns undefined and takes the
		composable down on its first line. `runWithContext` gives it one without a DOM to mount
		into — this suite never renders anything, and asking for a document to answer a question
		about a plain object would be the wrong price.
	*/
	const dragDrop = createApp({}).runWithContext(() => useDragDrop(
		engine,
		{ currentFolderId: ref(null) } as never,
		{ selectedIds: ref(new Set()), selectedItems: ref([]) } as never,
		ref(config as VobConfig),
		ref({}) as never,
		'probe',
		(() => ({})) as never,
	));
	return (target: string | null | VobItem) => dragDrop.dropzoneOpts(target) as Opts;
}

/** A zone with no keys can never become valid — the manager intersects key lists. */
const refused = (opts: Opts): boolean => opts.keys === undefined;

describe('which targets take a drop', () => {

	it('a folder row does', () => {
		const opts = fixture([item({ id: 'f', type: 'folder' })])(item({ id: 'f', type: 'folder' }));
		expect(refused(opts)).toBe(false);
		expect(opts.ctx).toEqual({ folderId: 'f' });
	});

	it('and the root does, which is a bare null', () => {
		// The body zone of a browser at its root. There is no item there to carry a flag, so
		// nothing below can refuse it — a host wanting the root locked has `readOnly`.
		const opts = fixture([])(null);
		expect(refused(opts)).toBe(false);
		expect(opts.ctx).toEqual({ folderId: null });
	});

	it('a leaf row does not', () => {
		const opts = fixture([item({ id: 'a' })])(item({ id: 'a' }));
		expect(refused(opts)).toBe(true);
	});

	it('and nothing does while the browser is read-only', () => {
		expect(refused(fixture([], { readOnly: true })(null))).toBe(true);
		expect(refused(fixture([], { readOnly: true })(item({ type: 'folder' })))).toBe(true);
	});
});

describe('noDrop', () => {

	it('refuses a folder ROW that carries it', () => {
		const locked = item({ id: 'lock', type: 'folder', noDrop: true });
		expect(refused(fixture([locked])(locked))).toBe(true);
	});

	/*
		── AND THE SAME FOLDER FROM THE INSIDE ─────────────────────────────────────────
		The half a rule written for rows would miss. Once the user has navigated into the
		folder, the zone is its body and the target arrives as a bare id — so a check that only
		looked at the item it was handed would lock the folder from the outside and leave it
		open from the inside, which is worse than not having the flag.
	*/
	it('and refuses it from the inside, where the target is a bare id', () => {
		const locked = item({ id: 'lock', type: 'folder', noDrop: true });
		expect(refused(fixture([locked])('lock'))).toBe(true);
	});

	it('while its neighbours still take drops', () => {
		// The flag is per item, not per type: two folders of the same type, one locked.
		const locked = item({ id: 'lock', type: 'folder', noDrop: true });
		const open = item({ id: 'open', type: 'folder' });
		const zone = fixture([locked, open]);
		expect(refused(zone(open))).toBe(false);
		expect(refused(zone('open'))).toBe(false);
	});

	it('and absent or false is not a lock', () => {
		/*
			Read by plain truthiness, which is how `noDelete` and `noRename` read theirs. It was
			`=== true` first and the sweep could not tell the two apart — a strictness with no
			observable difference, giving this flag its own rule for no reason. So the three
			siblings agree, and what is asserted is the part a host can rely on.
		*/
		const zone = (noDrop: unknown) => fixture(
			[item({ id: 'f', type: 'folder', noDrop } as Partial<VobItem>)],
		)('f');
		expect(refused(zone(undefined))).toBe(false);
		expect(refused(zone(false))).toBe(false);
		expect(refused(zone(true))).toBe(true);
	});

	it('and an id with no item behind it is not a lock', () => {
		// A folder the registry has not loaded yet — a lazy source mid-fetch. Refusing there
		// would turn a loading folder into a locked one.
		expect(refused(fixture([])('not-loaded'))).toBe(false);
	});
});
