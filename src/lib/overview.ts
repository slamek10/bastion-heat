/**
 * Pregled's layout: panels (groups) that hold cards, and cards on their own
 * between them. Cards are the circuit, the AC, hot water, pressure, valves,
 * the automation and every room ("room:<id>"). Saved in settings.overview;
 * an empty list is the default layout.
 */
import type { OverviewBlock } from '$lib/types';

export const BUILTIN_ITEMS = ['zone', 'ac', 'dhw', 'pressure', 'brain', 'valves'] as const;
export const ITEM = /^(zone|ac|dhw|pressure|valves|brain|room:[\w-]{1,40})$/;
export const roomItem = (id: string) => `room:${id}`;

/** the panels named on first start: central heating, water & pressure, rooms; valves alone at the bottom */
export function defaultLayout(roomIds: string[]): OverviewBlock[] {
	return [
		{ group: 'central', items: ['zone', 'ac'] },
		{ group: 'water', items: ['dhw', 'pressure'] },
		{ group: 'rooms', items: roomIds.map(roomItem) },
		{ item: 'brain' },
		{ item: 'valves' }
	];
}

const isGroup = (block: OverviewBlock): block is Extract<OverviewBlock, { group: string }> =>
	'group' in block;

/**
 * The saved layout made whole: rooms that are gone drop out, a card that is
 * nowhere yet is added - a new room into the panel that holds rooms, anything
 * else on its own at the end.
 */
export function arrange(saved: OverviewBlock[] | undefined, roomIds: string[]): OverviewBlock[] {
	if (!saved?.length) return defaultLayout(roomIds);
	const known = new Set<string>([...BUILTIN_ITEMS, ...roomIds.map(roomItem)]);
	const seen = new Set<string>();
	const keep = (id: string) => known.has(id) && !seen.has(id) && !!seen.add(id);
	const blocks: OverviewBlock[] = [];
	for (const block of saved) {
		if (isGroup(block)) blocks.push({ ...block, items: block.items.filter(keep) });
		else if (keep(block.item)) blocks.push({ item: block.item });
	}
	const roomsHome =
		blocks.find((block) => isGroup(block) && block.group === 'rooms') ??
		blocks.find((block) => isGroup(block) && block.items.some((id) => id.startsWith('room:')));
	for (const id of roomIds.map(roomItem)) {
		if (seen.has(id)) continue;
		if (roomsHome && isGroup(roomsHome)) roomsHome.items.push(id);
		else blocks.push({ item: id });
		seen.add(id);
	}
	for (const id of BUILTIN_ITEMS) if (!seen.has(id)) blocks.push({ item: id });
	return blocks;
}

/** where a dragged card or panel lands: inside a panel at an index, or among the top blocks */
export type Target = { group: string; index: number } | { top: number };

const HOLE = '\u0000';

/** a card moved: a placeholder goes in first, then the card leaves its old place, so indexes never shift */
export function moveItem(blocks: OverviewBlock[], id: string, target: Target): OverviewBlock[] {
	const next: OverviewBlock[] = blocks.map((block) =>
		isGroup(block) ? { ...block, items: [...block.items] } : { ...block }
	);
	if ('top' in target) next.splice(target.top, 0, { item: HOLE });
	else {
		const group = next.find((block) => isGroup(block) && block.group === target.group);
		if (!group || !isGroup(group)) return blocks;
		group.items.splice(target.index, 0, HOLE);
	}
	return next
		.filter((block) => isGroup(block) || block.item !== id)
		.map((block) =>
			isGroup(block)
				? {
						...block,
						items: block.items
							.filter((item) => item !== id)
							.map((item) => (item === HOLE ? id : item))
					}
				: block.item === HOLE
					? { item: id }
					: block
		);
}

/** a whole panel moved among the top blocks */
export function moveGroup(blocks: OverviewBlock[], group: string, top: number): OverviewBlock[] {
	const from = blocks.findIndex((block) => isGroup(block) && block.group === group);
	if (from < 0) return blocks;
	const next = [...blocks];
	const [moved] = next.splice(from, 1);
	next.splice(top > from ? top - 1 : top, 0, moved);
	return next;
}

/** a panel removed: its cards stay where it was, on their own */
export function removeGroup(blocks: OverviewBlock[], group: string): OverviewBlock[] {
	return blocks.flatMap((block) =>
		isGroup(block) && block.group === group ? block.items.map((item) => ({ item })) : [block]
	);
}

/** a panel's place among the top blocks */
export type GroupAt = { group: Extract<OverviewBlock, { group: string }>; index: number };
/** a loose card's place among the top blocks */
export type ItemAt = { id: string; index: number };

/**
 * Pregled's rows: a panel with more than two shown cards is wide and takes a
 * row of its own; every other run of loose cards and small panels shares a
 * row, in the saved order. A panel with nothing shown is left out, except
 * while editing (then it counts as small).
 */
export type Row = { wide: GroupAt } | { blocks: (GroupAt | ItemAt)[] };

export const WIDE_AFTER = 2;

export function buildRows(
	blocks: OverviewBlock[],
	shown: (id: string) => boolean,
	editing: boolean
): Row[] {
	const out: Row[] = [];
	const share = (entry: GroupAt | ItemAt) => {
		const last = out.at(-1);
		if (last && 'blocks' in last) last.blocks.push(entry);
		else out.push({ blocks: [entry] });
	};
	blocks.forEach((block, index) => {
		if (isGroup(block)) {
			const count = block.items.filter(shown).length;
			if (!count && !editing) return;
			if (count > WIDE_AFTER) out.push({ wide: { group: block, index } });
			else share({ group: block, index });
		} else if (shown(block.item)) share({ id: block.item, index });
	});
	return out;
}

/** a stable key for a row and for a block in it */
export const blockKey = (entry: GroupAt | ItemAt) =>
	'group' in entry ? `g:${entry.group.group}` : `i:${entry.id}`;
export const rowKey = (row: Row) => ('wide' in row ? blockKey(row.wide) : blockKey(row.blocks[0]));

/* ---- drag & drop: where the pointer lands, without the DOM ---- */

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}
/** a card inside a panel, as measured */
export interface SlotBox {
	id: string;
	/** its place in the panel's items */
	index: number;
	key: string;
	box: Box;
}
/** a top-level block (a loose card or a panel), as measured, in page order */
export interface BlockBox {
	key: string;
	/** its place among the top blocks */
	index: number;
	box: Box;
	item?: string;
	group?: { id: string; stacked: boolean; head?: Box; slots: SlotBox[]; size: number };
}
export type Dragged = { item: string } | { group: string };
export type Side = 'left' | 'right' | 'top' | 'bottom' | 'in';
export interface Drop {
	target: Target;
	/** the element the marker belongs to */
	key: string;
	side: Side;
	/** the marker line (none for 'in': the panel lights up) */
	mark?: Box;
}

const within = (box: Box, x: number, y: number) =>
	x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
const midX = (box: Box) => (box.left + box.right) / 2;
const midY = (box: Box) => (box.top + box.bottom) / 2;
/** another box on the same line: they overlap in height and sit side by side */
const besides = (box: Box, other: Box) =>
	Math.min(box.bottom, other.bottom) > Math.max(box.top, other.top) &&
	(other.right <= box.left || other.left >= box.right);
const sideways = (box: Box, all: Box[]) =>
	all.some((other) => other !== box && besides(box, other));

/** the outer part of a block that means "before/after it": a quarter, at least 2rem, at most 40% */
const edge = (size: number) => Math.min(Math.max(size * 0.25, 32), size * 0.4);

/** a thin line beside the box, in the gap: offset is half the gap */
export function markLine(box: Box, side: Side, offset: number): Box | undefined {
	switch (side) {
		case 'left':
			return {
				left: box.left - offset - 2,
				right: box.left - offset + 2,
				top: box.top,
				bottom: box.bottom
			};
		case 'right':
			return {
				left: box.right + offset - 2,
				right: box.right + offset + 2,
				top: box.top,
				bottom: box.bottom
			};
		case 'top':
			return {
				left: box.left,
				right: box.right,
				top: box.top - offset - 2,
				bottom: box.top - offset + 2
			};
		case 'bottom':
			return {
				left: box.left,
				right: box.right,
				top: box.bottom + offset - 2,
				bottom: box.bottom + offset + 2
			};
		default:
			return undefined;
	}
}

const TOP_GAP = 8;
const CARD_GAP = 6;

/** whether a drop would leave the layout as it is */
export function noop(blocks: OverviewBlock[], dragged: Dragged, target: Target) {
	const next =
		'item' in dragged
			? moveItem(blocks, dragged.item, target)
			: 'top' in target
				? moveGroup(blocks, dragged.group, target.top)
				: blocks;
	return JSON.stringify(next) === JSON.stringify(blocks);
}

/**
 * Where a drop at (x, y) lands. 'keep' means nothing new here (over the
 * dragged thing itself or a panel's header): keep the last target.
 * undefined means no drop: it would change nothing.
 *  - a block beside others (a shared row) has its before/after edges left
 *    and right; any other block, top and bottom
 *  - over a panel's edge a card goes before/after the panel; over its
 *    middle, into it, next to the nearest card (above/below in a stacked
 *    panel or a single column, else left/right)
 *  - a panel, or a card over a loose card, goes before/after by the middle
 *  - in a gap: on a shared line by the side, else by height
 */
export function dropAt(
	x: number,
	y: number,
	boxes: BlockBox[],
	dragged: Dragged,
	blocks: OverviewBlock[]
): Drop | 'keep' | undefined {
	const result = (drop: Drop | 'keep' | undefined) =>
		drop && drop !== 'keep' && noop(blocks, dragged, drop.target) ? undefined : drop;
	const top = (block: BlockBox, after: boolean, across: boolean): Drop => {
		const side: Side = across ? (after ? 'right' : 'left') : after ? 'bottom' : 'top';
		return {
			target: { top: block.index + (after ? 1 : 0) },
			key: block.key,
			side,
			mark: markLine(block.box, side, TOP_GAP)
		};
	};
	const all = boxes.map((block) => block.box);
	const hit = boxes.find((block) => within(block.box, x, y));

	if (!hit) {
		if (!boxes.length) return undefined;
		const line = boxes.filter((block) => y >= block.box.top && y <= block.box.bottom);
		if (line.length > 1) {
			const before = line.find((block) => x < midX(block.box));
			return result(before ? top(before, false, true) : top(line.at(-1)!, true, true));
		}
		if (line.length === 1) return result(top(line[0], y > midY(line[0].box), false));
		const below = boxes.find((block) => y < midY(block.box));
		if (below) return result(top(below, false, false));
		const last = boxes.at(-1)!;
		const side: Side = 'bottom';
		return result({
			target: { top: blocks.length },
			key: last.key,
			side,
			mark: markLine(last.box, side, TOP_GAP)
		});
	}

	const across = sideways(hit.box, all);
	const { box } = hit;
	if ('group' in dragged) {
		if (hit.group?.id === dragged.group) return 'keep';
		return result(top(hit, across ? x > midX(box) : y > midY(box), across));
	}
	if (hit.item !== undefined) {
		if (hit.item === dragged.item) return 'keep';
		return result(top(hit, across ? x > midX(box) : y > midY(box), across));
	}
	const group = hit.group!;
	// a panel's edges: before/after the panel
	const size = across ? box.right - box.left : box.bottom - box.top;
	const from = across ? x - box.left : y - box.top;
	const zone = edge(size);
	if (from < zone) return result(top(hit, false, across));
	if (from > size - zone) return result(top(hit, true, across));
	// its middle: into it
	if (group.head && within(group.head, x, y)) return 'keep';
	const own = group.slots.find((slot) => slot.id === dragged.item);
	if (own && within(own.box, x, y)) return 'keep';
	const slots = group.slots.filter((slot) => slot.id !== dragged.item);
	if (!slots.length)
		return result({ target: { group: group.id, index: group.size }, key: hit.key, side: 'in' });
	const distance = (slot: SlotBox) => Math.hypot(x - midX(slot.box), y - midY(slot.box));
	const slot =
		slots.find((entry) => within(entry.box, x, y)) ??
		slots.reduce((best, entry) => (distance(entry) < distance(best) ? entry : best));
	const slotBoxes = group.slots.map((entry) => entry.box);
	const row = !group.stacked && sideways(slot.box, slotBoxes);
	const after = row ? x > midX(slot.box) : y > midY(slot.box);
	const side: Side = row ? (after ? 'right' : 'left') : after ? 'bottom' : 'top';
	return result({
		target: { group: group.id, index: slot.index + (after ? 1 : 0) },
		key: slot.key,
		side,
		mark: markLine(slot.box, side, CARD_GAP)
	});
}

export { isGroup };
