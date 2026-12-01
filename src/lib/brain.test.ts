import { describe, expect, it } from 'vitest';
import {
	decide,
	emptyMemory,
	fit,
	nextChange,
	rememberWindows,
	scheduleTarget,
	toSend,
	type Memory
} from '$lib/brain';
import { DEFAULT_SETTINGS, type HaState, type Room, type RoomReading } from '$lib/types';
import { houseMode, type HouseMode } from '$lib/houseMode';

const brain = { ...DEFAULT_SETTINGS.brain, enabled: true, dryRun: false };
const ZONE = 'climate.zone';
const trv = (id: string, temperature: number, extra: Record<string, unknown> = {}): HaState => ({
	entity_id: id,
	state: 'heat',
	attributes: { temperature, min_temp: 5, max_temp: 30, target_temp_step: 0.5, ...extra }
});
const room = (id: string, trvs: string[] = [], sensors = [`sensor.${id}`]): Room => ({
	id,
	name: id,
	sensors,
	aggregation: 'mean',
	trvs,
	windows: []
});
const reading = (roomId: string, value?: number, windowOpen = false): RoomReading => ({
	roomId,
	value,
	used: [],
	heating: false,
	waiting: false,
	controlled: true,
	old: false,
	windowOpen
});
const allWeek = [1, 2, 3, 4, 5, 6, 7];
const schedule = (temp = 21, base = 18) => ({
	enabled: true,
	base,
	blocks: [{ days: allWeek, from: '06:00', to: '22:00', temp }]
});
// Wednesday 2026-11-11 at 10:00 local time
const now = new Date(2026, 10, 11, 10, 0).getTime();

describe('schedule', () => {
	it('picks the block, else the base', () => {
		const s = {
			enabled: true,
			base: 18,
			blocks: [
				{ days: [1, 2, 3, 4, 5], from: '06:00', to: '08:00', temp: 21 },
				{ days: [6, 7], from: '08:00', to: '23:00', temp: 22 }
			]
		};
		expect(scheduleTarget(s, new Date(2026, 10, 11, 7, 0)).temp).toBe(21);
		expect(scheduleTarget(s, new Date(2026, 10, 11, 8, 0)).temp).toBe(18);
		expect(scheduleTarget(s, new Date(2026, 10, 14, 9, 0)).temp).toBe(22); // Saturday
	});

	it('finds the next change, skipping one to the same temperature', () => {
		expect(nextChange(schedule(), now)).toBe(new Date(2026, 10, 11, 22, 0).getTime());
		const night = new Date(2026, 10, 11, 23, 0).getTime();
		expect(nextChange(schedule(), night)).toBe(new Date(2026, 10, 12, 6, 0).getTime());
	});
});

describe('fit', () => {
	it('rounds to the step and keeps to the limits', () => {
		expect(fit(21.3, trv('a', 0))).toBe(21.5);
		expect(fit(3, trv('a', 0))).toBe(5);
		expect(fit(33, trv('a', 0, { max_temp: 28 }))).toBe(28);
	});
});

describe('decide', () => {
	const states = { 'climate.v1': trv('climate.v1', 21), [ZONE]: trv(ZONE, 21) };
	const inputs = (value: number | undefined, windowOpen = false) => [
		{ room: room('bed', ['climate.v1']), reading: reading('bed', value, windowOpen) }
	];

	it('leaves rooms without a schedule alone', () => {
		const result = decide(inputs(18), {}, brain, states, ZONE, emptyMemory(), now);
		expect(result.plans[0].managed).toBe(false);
		expect(result.wanted).toEqual([]);
	});

	it('opens the valve and raises the zone when the room is cold', () => {
		const result = decide(inputs(19), { bed: schedule() }, brain, states, ZONE, emptyMemory(), now);
		expect(result.plans[0]).toMatchObject({ calling: true, target: 21, source: 'schedule' });
		expect(result.wanted).toEqual([
			expect.objectContaining({ entity: 'climate.v1', temperature: 23, reason: 'brain_trv_open' }),
			expect.objectContaining({ entity: ZONE, temperature: 21, reason: 'brain_zone_demand' })
		]);
	});

	it('uses hysteresis: a warm room asks again only below target − 0.3', () => {
		const warm = emptyMemory();
		expect(
			decide(inputs(20.8), { bed: schedule() }, brain, states, ZONE, warm, now).plans[0].calling
		).toBe(false);
		const heating = { ...emptyMemory(), calling: { bed: true } };
		expect(
			decide(inputs(20.8), { bed: schedule() }, brain, states, ZONE, heating, now).plans[0].calling
		).toBe(true);
		expect(
			decide(inputs(21), { bed: schedule() }, brain, states, ZONE, heating, now).plans[0].calling
		).toBe(false);
	});

	it('closes the valve and puts the zone on eco when every room is warm', () => {
		const result = decide(
			inputs(21.5),
			{ bed: schedule() },
			brain,
			states,
			ZONE,
			emptyMemory(),
			now
		);
		expect(result.wanted).toEqual([
			expect.objectContaining({ entity: 'climate.v1', temperature: 5, reason: 'brain_trv_close' }),
			expect.objectContaining({ entity: ZONE, temperature: 17, reason: 'brain_zone_eco' })
		]);
	});

	it('closes the valve at once for an open window', () => {
		const memory = { ...emptyMemory(), sent: { 'climate.v1': { at: now - 60_000, temp: 23 } } };
		const result = decide(inputs(19, true), { bed: schedule() }, brain, states, ZONE, memory, now);
		const valve = result.send.find((item) => item.entity === 'climate.v1');
		expect(valve).toMatchObject({ temperature: 5, urgent: true, reason: 'brain_trv_window' });
	});

	it('follows a manual change until it runs out', () => {
		const memory = { ...emptyMemory(), overrides: { bed: { temp: 23, until: now + 3_600_000 } } };
		const plan = decide(inputs(22), { bed: schedule() }, brain, states, ZONE, memory, now).plans[0];
		expect(plan).toMatchObject({ target: 23, source: 'override', calling: true });
		const expired = { ...emptyMemory(), overrides: { bed: { temp: 23, until: now - 1 } } };
		expect(
			decide(inputs(22), { bed: schedule() }, brain, states, ZONE, expired, now).plans[0].target
		).toBe(21);
	});

	it('never aims below frost protection', () => {
		const plan = decide(inputs(6), { bed: schedule(5, 5) }, brain, states, ZONE, emptyMemory(), now)
			.plans[0];
		expect(plan).toMatchObject({ target: 7, calling: true });
	});

	it('keeps the last answer when the room has no reading', () => {
		const memory = { ...emptyMemory(), calling: { bed: true } };
		const plan = decide(inputs(undefined), { bed: schedule() }, brain, states, ZONE, memory, now)
			.plans[0];
		expect(plan).toMatchObject({ calling: true, reason: 'brain_no_reading' });
	});

	it('keeps the boiler running for another room when the thermostat room is warm', () => {
		const living = room('living', [], ['sensor.zone_indoor']);
		const result = decide(
			[
				{ room: living, reading: reading('living', 22.6), zone: ZONE },
				{ room: room('bed', ['climate.v1']), reading: reading('bed', 19) }
			],
			{ living: schedule(22), bed: schedule(21) },
			brain,
			states,
			ZONE,
			emptyMemory(),
			now
		);
		expect(result.wanted.find((item) => item.entity === ZONE)?.temperature).toBe(23);
	});

	it('sets the zone to its own room, not to a warmer target elsewhere', () => {
		const living = room('living', [], ['sensor.zone_indoor']);
		const memory = { ...emptyMemory(), overrides: { bed: { temp: 23, until: now + 3_600_000 } } };
		const result = decide(
			[
				{ room: living, reading: reading('living', 21.4), zone: ZONE },
				{ room: room('bed', ['climate.v1']), reading: reading('bed', 20.8) }
			],
			{ living: schedule(22), bed: schedule(21) },
			brain,
			states,
			ZONE,
			memory,
			now
		);
		expect(result.wanted.find((item) => item.entity === ZONE)?.temperature).toBe(22);
		expect(result.wanted.find((item) => item.entity === 'climate.v1')?.temperature).toBe(25);
	});

	it('says "close to the target" inside the hysteresis', () => {
		const plan = decide(inputs(20.8), { bed: schedule() }, brain, states, ZONE, emptyMemory(), now)
			.plans[0];
		expect(plan.reason).toBe('brain_near');
	});

	it('does not touch the zone while its own room has no schedule', () => {
		const living = room('living', [], ['sensor.zone_indoor']);
		const result = decide(
			[
				{ room: living, reading: reading('living', 22), zone: ZONE },
				{ room: room('bed', ['climate.v1']), reading: reading('bed', 19) }
			],
			{ bed: schedule() },
			brain,
			states,
			ZONE,
			emptyMemory(),
			now
		);
		expect(result.wanted.map((item) => item.entity)).toEqual(['climate.v1']);
	});
});

describe('toSend', () => {
	const item = {
		entity: 'climate.v1',
		kind: 'trv' as const,
		temperature: 23,
		urgent: false,
		reason: 'brain_trv_open' as const,
		vars: {}
	};
	const states = { 'climate.v1': trv('climate.v1', 5) };

	it('sends only a real change, and not twice within the gap', () => {
		expect(toSend([item], states, emptyMemory(), brain, now)).toHaveLength(1);
		const same = { 'climate.v1': trv('climate.v1', 23) };
		expect(toSend([item], same, emptyMemory(), brain, now)).toHaveLength(0);
		const recent = { ...emptyMemory(), sent: { 'climate.v1': { at: now - 5 * 60_000, temp: 5 } } };
		expect(toSend([item], states, recent, brain, now)).toHaveLength(0);
		const older = { ...emptyMemory(), sent: { 'climate.v1': { at: now - 20 * 60_000, temp: 5 } } };
		expect(toSend([item], states, older, brain, now)).toHaveLength(1);
	});

	it('in the trial mode compares with what it would have sent', () => {
		const trial = { ...brain, dryRun: true };
		const would = { ...emptyMemory(), sent: { 'climate.v1': { at: now - 3_600_000, temp: 23 } } };
		expect(toSend([item], states, would, trial, now)).toHaveLength(0);
	});
});

describe('house mode', () => {
	const states = { 'climate.v1': trv('climate.v1', 21), [ZONE]: trv(ZONE, 21) };
	const inputs = [{ room: room('bed', ['climate.v1']), reading: reading('bed', 19) }];
	const plan = (mode?: HouseMode, b = brain, memory = emptyMemory()) =>
		decide(inputs, { bed: schedule(21) }, b, states, ZONE, memory, now, mode).plans[0];

	it('reads the options in Croatian and English', () => {
		expect(houseMode('Godišnji')).toBe('vacation');
		expect(houseMode('Noć')).toBe('night');
		expect(houseMode('away')).toBe('away');
		expect(houseMode('unavailable')).toBeUndefined();
		expect(houseMode(undefined)).toBeUndefined();
	});

	it('lowers the schedule while away or on vacation, until the mode changes', () => {
		expect(plan('away')).toMatchObject({ target: 17, source: 'away', until: undefined });
		expect(plan('vacation')).toMatchObject({ target: 12, source: 'vacation' });
		expect(plan('home')).toMatchObject({ target: 21, source: 'schedule' });
		expect(plan('night')).toMatchObject({ target: 21, source: 'schedule' });
	});

	it('never raises a lower schedule, and frost protection still holds', () => {
		const cold = decide(
			inputs,
			{ bed: schedule(15, 15) },
			brain,
			states,
			ZONE,
			emptyMemory(),
			now,
			'away'
		);
		expect(cold.plans[0]).toMatchObject({ target: 15, source: 'schedule' });
		expect(plan('vacation', { ...brain, vacationTemp: 4 }).target).toBe(brain.frostTemp);
	});

	it('leaves a manual change alone, and does nothing when switched off', () => {
		const memory = { ...emptyMemory(), overrides: { bed: { temp: 22, until: now + 3_600_000 } } };
		expect(plan('away', brain, memory)).toMatchObject({ target: 22, source: 'override' });
		expect(plan('vacation', { ...brain, followMode: false })).toMatchObject({
			target: 21,
			source: 'schedule'
		});
	});
});

describe('open window: wait before closing, reopen at once', () => {
	const MIN = 60_000;
	const states = { 'climate.v1': trv('climate.v1', 23), [ZONE]: trv(ZONE, 21) };
	const bed = room('bed', ['climate.v1']);
	// the room is cold and has been heating: valve open at 23, zone at 21
	const openFor = (minutes: number | undefined) => [
		{
			room: bed,
			reading: {
				...reading('bed', 19, minutes !== undefined),
				...(minutes !== undefined && { windowOpenSince: now - minutes * MIN })
			},
			zone: ZONE
		}
	];
	const heating = (): Memory => ({
		...emptyMemory(),
		calling: { bed: true },
		sent: {
			'climate.v1': { at: now - 30 * MIN, temp: 23 },
			[ZONE]: { at: now - 30 * MIN, temp: 21 }
		}
	});
	const run = (minutes: number | undefined, memory: Memory, settings = brain, at = now) =>
		decide(openFor(minutes), { bed: schedule() }, settings, states, ZONE, memory, at);

	it('keeps heating while the window has been open less than windowDelay', () => {
		const result = run(1, heating());
		expect(result.plans[0]).toMatchObject({ reason: 'brain_wants_heat', calling: true });
		expect(result.send).toEqual([]);
		expect(result.wanted.find((item) => item.entity === 'climate.v1')).toMatchObject({
			temperature: 23,
			reason: 'brain_trv_open'
		});
	});

	it('closes the valve at once after windowDelay', () => {
		const result = run(2, heating());
		expect(result.plans[0].reason).toBe('brain_window');
		expect(result.send.find((item) => item.entity === 'climate.v1')).toMatchObject({
			temperature: 5,
			urgent: true,
			reason: 'brain_trv_window'
		});
	});

	it('with windowDelay 0 closes on the first round', () => {
		const result = run(0, heating(), { ...brain, windowDelay: 0 });
		expect(result.plans[0].reason).toBe('brain_window');
		expect(result.send.map((item) => item.reason)).toContain('brain_trv_window');
	});

	it('reopens the valve and raises the zone on the round after the window closes', () => {
		const memory = heating();
		// the window has been open 2 min: valve closes, the zone goes to eco (it waits the gap)
		const closing = run(2, memory);
		rememberWindows(memory, closing.plans, closing.wanted, closing.send);
		for (const item of closing.send) memory.sent[item.entity] = { at: now, temp: item.temperature };
		expect(memory.windowClosed).toEqual({ bed: true });
		// the zone was sent to eco anyway (the test pretends it went out)
		memory.sent[ZONE] = { at: now, temp: 17 };
		const shut = { ...states, 'climate.v1': trv('climate.v1', 5), [ZONE]: trv(ZONE, 17) };

		// 3 minutes later the window is closed (minMinutes is 15)
		const later = now + 3 * MIN;
		const back = decide(openFor(undefined), { bed: schedule() }, brain, shut, ZONE, memory, later);
		expect(back.send).toEqual([
			expect.objectContaining({ entity: 'climate.v1', reason: 'brain_trv_open', urgent: true }),
			expect.objectContaining({ entity: ZONE, reason: 'brain_zone_demand', urgent: true })
		]);
		rememberWindows(memory, back.plans, back.wanted, back.send);
		expect(memory.windowClosed).toEqual({});
		for (const item of back.send) memory.sent[item.entity] = { at: later, temp: item.temperature };

		// a later ordinary change waits the gap again
		const warm = { ...states, 'climate.v1': trv('climate.v1', 23) };
		const after = now + 6 * MIN;
		const input = [{ room: bed, reading: reading('bed', 22), zone: ZONE }];
		const ordinary = decide(input, { bed: schedule() }, brain, warm, ZONE, memory, after);
		expect(ordinary.wanted.find((item) => item.entity === 'climate.v1')).toMatchObject({
			reason: 'brain_trv_close',
			urgent: false
		});
		expect(ordinary.send).toEqual([]);
	});

	it('forgets the window when the room stays closed because it is warm', () => {
		const memory = { ...emptyMemory(), windowClosed: { bed: true } };
		const input = [{ room: bed, reading: reading('bed', 22), zone: ZONE }];
		const shut = { ...states, 'climate.v1': trv('climate.v1', 5) };
		const result = decide(input, { bed: schedule() }, brain, shut, ZONE, memory, now);
		rememberWindows(memory, result.plans, result.wanted, result.send);
		expect(memory.windowClosed).toEqual({});
	});

	it('loads an old brain.json without windowClosed', () => {
		const old = { calling: { bed: true }, overrides: {}, sent: {} };
		const memory: Memory = { ...emptyMemory(), ...old };
		expect(memory.windowClosed).toEqual({});
		expect(() => run(undefined, memory)).not.toThrow();
		const bare = old as unknown as Memory;
		const result = run(2, bare);
		expect(() => rememberWindows(bare, result.plans, result.wanted, result.send)).not.toThrow();
		expect(bare.windowClosed).toEqual({ bed: true });
	});
});
