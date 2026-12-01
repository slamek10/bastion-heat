import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '$lib/types';

let saved: Settings;
vi.mock('$lib/server/store', () => ({
	loadSettings: async () => structuredClone(saved),
	saveSettings: async (settings: Settings) => {
		saved = settings;
	}
}));
vi.mock('$lib/server/heat', () => ({ refreshWatched: async () => {} }));
vi.mock('$lib/server/brain', () => ({ settingsChanged: async () => {} }));

const { PUT } = await import('./+server');

const put = async (brain: Record<string, unknown>) => {
	const request = new Request('http://x/_api/settings', {
		method: 'PUT',
		body: JSON.stringify({ brain })
	});
	return ((await (await PUT({ request } as never)).json()) as Settings).brain;
};

describe('settings: windowDelay', () => {
	beforeEach(() => {
		saved = structuredClone(DEFAULT_SETTINGS);
	});

	it('defaults to 2 and saves whole minutes within 0–30', async () => {
		expect(DEFAULT_SETTINGS.brain.windowDelay).toBe(2);
		expect((await put({ windowDelay: 5 })).windowDelay).toBe(5);
		expect((await put({ windowDelay: 2.6 })).windowDelay).toBe(3);
		expect((await put({ windowDelay: 45 })).windowDelay).toBe(30);
		expect((await put({ windowDelay: -4 })).windowDelay).toBe(0);
		expect((await put({ windowDelay: 'x' })).windowDelay).toBe(0);
		expect((await put({})).windowDelay).toBe(0);
		expect(saved.brain.windowDelay).toBe(0);
	});
});
