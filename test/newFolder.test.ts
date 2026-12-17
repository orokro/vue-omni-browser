import { describe, expect, it, vi } from 'vitest';
import { canCreateFolder, createFolder } from '../src/core/newFolder';
import type { VobApi, VobConfig } from '../src/types';

/**
 * Making a folder: the one function the four gestures now share.
 *
 * ── THEY HAD DRIFTED, WHICH IS THE WHOLE REASON THIS FILE EXISTS ────────────────────
 * New Folder is on the buttons bar, in two context menus, and on a key a host can bind. Each
 * wrote out the same three steps and no two agreed: the button used the literal name instead
 * of a free one, the button never called `onCreate` at all, and every one of them skipped the
 * rename whenever `onCreate` was present — which is every browser in this application, and is
 * why Greg reported *"when adding a new folder, it should automatically be in re-name mode."*
 *
 * So what is asserted is the behaviour all four now inherit, rather than four call sites.
 */

/** A document stub that records the rename events dispatched at it. */
function withDocument(): { events: string[] } {
	const events: string[] = [];
	(globalThis as unknown as { document: unknown }).document = {
		dispatchEvent: (e: CustomEvent<{ id: string }>) => { events.push(e.detail.id); },
		addEventListener: () => {},
		removeEventListener: () => {},
	};
	// `CustomEvent` is not in node's globals before the detail is read back out of one.
	(globalThis as unknown as { CustomEvent: unknown }).CustomEvent
		= class { constructor(public type: string, public init: { detail: unknown }) {
			this.detail = init.detail;
		} detail: unknown; };
	return { events };
}

/** Enough engine for the three things `createFolder` asks of it. */
function engineOf(made: { name?: string } = {}) {
	return {
		uniqueChildName: (base: string) => `${base} 2`,
		createItem: (item: { name: string }) => { made.name = item.name; return 'new-id'; },
	} as never;
}

const API = {} as VobApi;

describe('whether New Folder is offered at all', () => {

	it('follows readOnly when nothing says otherwise', () => {
		expect(canCreateFolder({})).toBe(true);
		expect(canCreateFolder({ readOnly: true })).toBe(false);
	});

	it('is allowed in a read-only browser that asked for it', () => {
		/*
			The save-dialog case, and not a contradiction: every operating system's refuses to
			rename or delete what you are browsing and will happily make you somewhere new to
			put what you are saving. @see VobConfig.allowNewFolder.
		*/
		expect(canCreateFolder({ readOnly: true, allowNewFolder: true })).toBe(true);
		expect(canCreateFolder({ allowNewFolder: false })).toBe(false);
	});
});

describe('making one, uncontrolled', () => {

	it('takes a free name rather than the literal one', () => {
		// The buttons bar used `New Folder` verbatim, so a second one collided with the first
		// in silence. The other three asked; now there is nowhere left to disagree.
		const made: { name?: string } = {};
		withDocument();
		createFolder(engineOf(made), null, {}, API);
		expect(made.name).toBe('New Folder 2');
	});

	it('opens the rename editor on what it made', () => {
		const { events } = withDocument();
		vi.useFakeTimers();
		createFolder(engineOf(), null, {}, API);
		vi.runAllTimers();
		vi.useRealTimers();
		expect(events).toEqual(['new-id']);
	});
});

describe('making one, controlled', () => {

	it('asks the host instead of touching the registry', () => {
		const onCreate = vi.fn();
		const made: { name?: string } = {};
		withDocument();
		createFolder(engineOf(made), 'parent', { onCreate }, API);
		expect(onCreate).toHaveBeenCalledWith('folder', 'New Folder 2', 'parent', API);
		// The button's old body called `createItem` directly here, which put a row in VOB's
		// registry that the host never heard about — a delete-key bug, a third time.
		expect(made.name).toBeUndefined();
	});

	it('renames when the host answers with an id', () => {
		/*
			── THE HALF THAT WAS MISSING, AND WHY IT HAD TO BE THE HOST'S ANSWER ───────
			Controlled, the library mints nothing, so it had no id to open the editor on and
			quietly did not. A host that knows the row it just made can say so, and gets the
			same one-gesture behaviour as an uncontrolled browser.
		*/
		const { events } = withDocument();
		vi.useFakeTimers();
		createFolder(engineOf(), null, { onCreate: () => 'host-id' }, API);
		vi.runAllTimers();
		vi.useRealTimers();
		expect(events).toEqual(['host-id']);
	});

	it('stays quiet when the host cannot name it', () => {
		// An asynchronous create — a library folder over IPC — has no id yet, and an id
		// returned early would be one `startRename` looks up and does not find. Saying nothing
		// leaves the host to dispatch it after its own refresh, which is the path it has.
		const { events } = withDocument();
		vi.useFakeTimers();
		createFolder(engineOf(), null, { onCreate: () => undefined }, API);
		vi.runAllTimers();
		vi.useRealTimers();
		expect(events).toEqual([]);
	});
});

describe('making one in a read-only browser', () => {

	it('asks for the name first, because there is no rename editor to open', () => {
		/*
			`startRename` refuses outright under `readOnly` — renaming the files you are
			browsing is exactly what read-only means. So the name is prompted for instead,
			which is also what every save dialog does. Same gesture, same destination, the only
			route each has open.
		*/
		withDocument();
		const onCreate = vi.fn();
		const prompt = vi.fn(async () => 'Mixes');
		const config: VobConfig = { readOnly: true, allowNewFolder: true, onCreate };
		const id = createFolder(engineOf(), 'here', config, API, { prompt } as never);

		expect(id).toBeNull();
		expect(prompt).toHaveBeenCalledWith('Name the new folder', 'New Folder 2');
		return Promise.resolve().then(() => {
			expect(onCreate).toHaveBeenCalledWith('folder', 'Mixes', 'here', API);
		});
	});

	it('makes nothing when the prompt is cancelled or left empty', async () => {
		withDocument();
		const onCreate = vi.fn();
		const config: VobConfig = { readOnly: true, allowNewFolder: true, onCreate };
		createFolder(engineOf(), null, config, API, { prompt: async () => null } as never);
		createFolder(engineOf(), null, config, API, { prompt: async () => '   ' } as never);
		await Promise.resolve();
		await Promise.resolve();
		expect(onCreate).not.toHaveBeenCalled();
	});
});
