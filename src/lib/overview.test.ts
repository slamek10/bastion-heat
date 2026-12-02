import { describe, expect, it } from 'vitest';
import {
	arrange,
	buildRows,
	dropAt,
	type BlockBox,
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

describe('dropAt', () => {
	const blocks: OverviewBlock[] = [
		{ group: 'central', items: ['zone', 'ac'] },
		{ group: 'rooms', items: ['room:a', 'room:b', 'room:c'] },
		{ group: 'water', items: ['dhw', 'pressure'] },
		{ item: 'brain' },
		{ item: 'valves' }
	];
	const box = (left: number, top: number, right: number, bottom: number) => ({
		left,
		top,
		right,
		bottom
	});
	const slot = (id: string, index: number, b: ReturnType<typeof box>) => ({
		id,
		index,
		key: `item:${id}`,
		box: b
	});
	// desktop: central (cards side by side), rooms (wide), then water | brain | valves in one row
	const desktop: BlockBox[] = [
		{
			key: 'group:central',
			index: 0,
			box: box(0, 0, 1200, 200),
			group: {
				id: 'central',
				stacked: false,
				head: box(15, 15, 1185, 40),
				slots: [slot('zone', 0, box(15, 50, 595, 185)), slot('ac', 1, box(605, 50, 1185, 185))],
				size: 2
			}
		},
		{
			key: 'group:rooms',
			index: 1,
			box: box(0, 216, 1200, 600),
			group: {
				id: 'rooms',
				stacked: false,
				head: box(15, 231, 1185, 256),
				slots: [
					slot('room:a', 0, box(15, 266, 395, 585)),
					slot('room:b', 1, box(405, 266, 785, 585)),
					slot('room:c', 2, box(795, 266, 1185, 585))
				],
				size: 3
			}
		},
		{
			key: 'group:water',
			index: 2,
			box: box(0, 616, 390, 1016),
			group: {
				id: 'water',
				stacked: true,
				head: box(15, 631, 375, 656),
				slots: [
					slot('dhw', 0, box(15, 666, 375, 830)),
					slot('pressure', 1, box(15, 842, 375, 1001))
				],
				size: 2
			}
		},
		{ key: 'item:brain', index: 3, box: box(406, 616, 796, 1016), item: 'brain' },
		{ key: 'item:valves', index: 4, box: box(812, 616, 1200, 1016), item: 'valves' }
	];
	const at = (
		x: number,
		y: number,
		dragged: { item: string } | { group: string },
		boxes = desktop
	) => dropAt(x, y, boxes, dragged, blocks);

	it('a card on the left or right edge of a panel in a shared row goes before or after it', () => {
		expect(at(20, 800, { item: 'brain' })).toMatchObject({ target: { top: 2 }, side: 'left' });
		// right after water is where brain already is: no marker
		expect(at(380, 900, { item: 'brain' })).toBeUndefined();
		expect(at(10, 900, { item: 'valves' })).toMatchObject({
			target: { top: 2 },
			key: 'group:water',
			side: 'left'
		});
		expect(at(380, 900, { item: 'valves' })).toMatchObject({ target: { top: 3 }, side: 'right' });
	});

	it('a card in the middle of a stacked panel goes in, above or below the nearest card', () => {
		const drop = at(200, 700, { item: 'brain' });
		expect(drop).toMatchObject({
			target: { group: 'water', index: 0 },
			key: 'item:dhw',
			side: 'top'
		});
		expect(at(200, 990, { item: 'brain' })).toMatchObject({
			target: { group: 'water', index: 2 },
			key: 'item:pressure',
			side: 'bottom'
		});
		// between the two cards, not over either: the nearest
		expect(at(200, 836, { item: 'brain' })).toMatchObject({
			target: { group: 'water', index: 1 },
			key: 'item:pressure',
			side: 'top'
		});
		const mark = (drop as { mark: { top: number; bottom: number } }).mark;
		expect(mark.bottom).toBeLessThan(666);
	});

	it('a wide panel has its edges at the top and bottom; cards in a grid go left or right', () => {
		expect(at(600, 230, { item: 'valves' })).toMatchObject({
			target: { top: 1 },
			key: 'group:rooms',
			side: 'top'
		});
		expect(at(600, 590, { item: 'valves' })).toMatchObject({ target: { top: 2 }, side: 'bottom' });
		expect(at(500, 400, { item: 'valves' })).toMatchObject({
			target: { group: 'rooms', index: 1 },
			key: 'item:room:b',
			side: 'left'
		});
		expect(at(700, 400, { item: 'valves' })).toMatchObject({
			target: { group: 'rooms', index: 2 },
			side: 'right'
		});
	});

	it('keeps the last target over the dragged card, its own panel or a header', () => {
		expect(at(600, 800, { item: 'brain' })).toBe('keep');
		expect(at(200, 920, { item: 'pressure' })).toBe('keep');
		// water's header, in the middle of the panel (its edges are left and right)
		expect(at(200, 643, { item: 'valves' })).toBe('keep');
		expect(at(600, 400, { group: 'rooms' })).toBe('keep');
	});

	it('shows nothing for a drop that changes nothing', () => {
		// zone just after itself, ac before itself
		expect(at(560, 120, { item: 'zone' })).toBe('keep');
		expect(at(640, 120, { item: 'zone' })).toBeUndefined();
		// a panel next to where it is
		expect(at(600, 150, { group: 'rooms' })).toBeUndefined();
	});

	it('a panel goes before or after a block by its middle; in a gap, by the side on a shared line', () => {
		expect(at(700, 900, { group: 'central' })).toMatchObject({
			target: { top: 4 },
			key: 'item:brain',
			side: 'right'
		});
		expect(at(804, 800, { group: 'central' })).toMatchObject({
			target: { top: 4 },
			key: 'item:valves',
			side: 'left'
		});
		// between rows: before the next one
		expect(at(600, 608, { item: 'zone' })).toMatchObject({ target: { top: 2 }, side: 'top' });
		// under everything: at the end
		expect(at(600, 1100, { item: 'zone' })).toMatchObject({ target: { top: 5 }, side: 'bottom' });
	});

	it('on a phone (one column) the edges are top and bottom', () => {
		const phone: BlockBox[] = [
			{
				...desktop[2],
				box: box(0, 0, 360, 400),
				group: {
					...desktop[2].group!,
					head: box(10, 10, 350, 35),
					slots: [
						slot('dhw', 0, box(10, 45, 350, 210)),
						slot('pressure', 1, box(10, 222, 350, 390))
					]
				}
			},
			{ key: 'item:brain', index: 3, box: box(0, 416, 360, 700), item: 'brain' },
			{ key: 'item:valves', index: 4, box: box(0, 716, 360, 1000), item: 'valves' }
		];
		expect(at(180, 10, { item: 'valves' }, phone)).toMatchObject({
			target: { top: 2 },
			key: 'group:water',
			side: 'top'
		});
		expect(at(180, 690, { item: 'valves' }, phone)).toBeUndefined(); // after brain = where it is
		expect(at(180, 430, { item: 'valves' }, phone)).toMatchObject({
			target: { top: 3 },
			side: 'top'
		});
		expect(at(180, 100, { item: 'valves' }, phone)).toMatchObject({
			target: { group: 'water', index: 0 },
			side: 'top'
		});
	});
});
