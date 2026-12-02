import { describe, expect, it } from 'vitest';
import {
	arrange,
	buildRows,
	defaultLayout,
	moveGroup,
	moveItem,
	removeGroup,
	rowKey,
	type Row
} from './overview';
import type { OverviewBlock } from './types';

describe('arrange', () => {
	it('starts from the default panels', () => {
		expect(arrange([], ['a', 'b'])).toEqual(defaultLayout(['a', 'b']));
		expect(defaultLayout(['a']).at(-1)).toEqual({ item: 'valves' });
	});

	it('drops rooms that are gone and adds new rooms to the rooms panel', () => {
		const saved = [
			{ group: 'mine', title: 'Kat', items: ['room:gone', 'room:a', 'zone'] },
			{ group: 'rooms', items: ['room:b'] }
		];
		const blocks = arrange(saved, ['a', 'b', 'c']);
		expect(blocks[0]).toEqual({ group: 'mine', title: 'Kat', items: ['room:a', 'zone'] });
		expect(blocks[1]).toEqual({ group: 'rooms', items: ['room:b', 'room:c'] });
		// the rest come back on their own
		expect(blocks.slice(2).map((block) => ('item' in block ? block.item : ''))).toEqual([
			'ac',
			'dhw',
			'pressure',
			'brain',
			'valves'
		]);
	});

	it('keeps a card in one place only', () => {
		const blocks = arrange([{ item: 'zone' }, { group: 'g', items: ['zone'] }], []);
		expect(blocks[1]).toEqual({ group: 'g', items: [] });
	});
});

describe('moveItem', () => {
	const start = defaultLayout(['a', 'b']);

	it('moves a card into another panel', () => {
		const next = moveItem(start, 'pressure', { group: 'central', index: 1 });
		expect(next[0]).toEqual({ group: 'central', items: ['zone', 'pressure', 'ac'] });
		expect(next[1]).toEqual({ group: 'water', items: ['dhw'] });
	});

	it('moves a card later in its own panel', () => {
		const next = moveItem(start, 'room:a', { group: 'rooms', index: 2 });
		expect(next[2]).toEqual({ group: 'rooms', items: ['room:b', 'room:a'] });
	});

	it('takes a card out of a panel and puts one in', () => {
		let next = moveItem(start, 'zone', { top: 0 });
		expect(next[0]).toEqual({ item: 'zone' });
		expect(next[1]).toEqual({ group: 'central', items: ['ac'] });
		next = moveItem(next, 'valves', { group: 'central', index: 0 });
		expect(next.some((block) => 'item' in block && block.item === 'valves')).toBe(false);
	});
});

describe('panels', () => {
	it('moves a panel', () => {
		const start = defaultLayout([]);
		expect(moveGroup(start, 'rooms', 0).map((b) => ('group' in b ? b.group : b.item))).toEqual([
			'rooms',
			'central',
			'water',
			'brain',
			'valves'
		]);
		expect(moveGroup(start, 'central', 3).map((b) => ('group' in b ? b.group : b.item))).toEqual([
			'water',
			'rooms',
			'central',
			'brain',
			'valves'
		]);
	});

	it('leaves the cards behind when a panel is removed', () => {
		const next = removeGroup(defaultLayout([]), 'water');
		expect(next[1]).toEqual({ item: 'dhw' });
		expect(next[2]).toEqual({ item: 'pressure' });
	});
});

describe('buildRows', () => {
	const all = () => true;
	/** a row as short names: a wide panel, or the blocks that share it */
	const names = (rows: Row[]) =>
		rows.map((row) =>
			'wide' in row
				? `wide:${row.wide.group.group}`
				: row.blocks.map((entry) => ('group' in entry ? entry.group.group : entry.id)).join('+')
		);
	const saved: OverviewBlock[] = [
		{ group: 'central', items: ['zone', 'ac'] },
		{ group: 'rooms', items: ['room:a', 'room:b', 'room:c'] },
		{ group: 'water', items: ['dhw', 'pressure'] },
		{ item: 'brain' },
		{ item: 'valves' }
	];

	it('puts small panels and loose cards next to each other; a wide panel takes its own row', () => {
		// central has 2 cards: small, but alone in its row before the wide rooms panel
		expect(names(buildRows(saved, all, false))).toEqual([
			'central',
			'wide:rooms',
			'water+brain+valves'
		]);
		const rows = buildRows(saved, all, false);
		const shared = rows[2] as Extract<Row, { blocks: unknown }>;
		expect(shared.blocks.map((entry) => entry.index)).toEqual([2, 3, 4]);
		expect(rows.map(rowKey)).toEqual(['g:central', 'g:rooms', 'g:water']);
	});

	it('counts only the shown cards', () => {
		const hidden = new Set(['ac', 'room:c']);
		const shown = (id: string) => !hidden.has(id);
		// rooms shows 2 cards now: small, and it joins the run around it
		expect(names(buildRows(saved, shown, false))).toEqual(['central+rooms+water+brain+valves']);
	});

	it('a third shown card makes a panel wide and breaks the run', () => {
		const blocks: OverviewBlock[] = [
			{ item: 'brain' },
			{ group: 'water', items: ['dhw', 'pressure', 'zone'] },
			{ item: 'valves' }
		];
		expect(names(buildRows(blocks, all, false))).toEqual(['brain', 'wide:water', 'valves']);
		const fewer = (id: string) => id !== 'zone';
		expect(names(buildRows(blocks, fewer, false))).toEqual(['brain+water+valves']);
	});

	it('leaves out an empty panel and hidden cards, except an empty panel while editing', () => {
		const blocks: OverviewBlock[] = [
			{ group: 'empty', items: [] },
			{ item: 'brain' },
			{ item: 'ac' }
		];
		const shown = (id: string) => id !== 'ac';
		expect(names(buildRows(blocks, shown, false))).toEqual(['brain']);
		expect(names(buildRows(blocks, shown, true))).toEqual(['empty+brain']);
	});
});
