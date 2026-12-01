import { DEFAULT_MODE_ENTITY } from '$lib/houseMode';

export type Locale = 'hr' | 'en';

/** the house's heating entities in Home Assistant */
export interface SystemEntities {
	/** the main heating zone (boiler / heat pump) */
	zone: string;
	/** air conditioning unit */
	ac?: string;
	flow?: string;
	outdoor?: string;
	pressure?: string;
	/** heating curve slope */
	curve?: string;
	/** hot water state */
	dhw?: string;
	/** a water_heater entity, when there is one: hot water boost through it */
	waterHeater?: string;
	/** the temperature the main thermostat measures */
	indoor?: string;
	/** outdoor humidity: a sensor, or a weather entity (its humidity and temperature) */
	outdoorHumidity?: string;
	/** the Bastion apps' house mode (lib/houseMode.ts), an input_select */
	mode?: string;
}

export type Aggregation = 'mean' | 'median' | 'min';

export interface Room {
	id: string;
	name: string;
	icon?: string;
	/** temperature sensors and climate entities (their current_temperature), combined */
	sensors: string[];
	aggregation: Aggregation;
	/** radiator valves (climate) in this room */
	trvs: string[];
	/** an air conditioner that may heat this room */
	ac?: string;
	/** window / door contacts and TRV window_open sensors */
	windows: string[];
	humidity?: string;
	/** a CO₂ sensor (ppm), for airing advice */
	co2?: string;
	/** the user's own names for the room's sensors and valves, by entity */
	labels?: Record<string, string>;
}

/** a stretch of the week at one temperature; days 1 = Monday … 7 = Sunday, "HH:MM" */
export interface ScheduleBlock {
	days: number[];
	from: string;
	to: string;
	temp: number;
}

/** a room's week: the blocks, and the base temperature between them */
export interface RoomSchedule {
	enabled: boolean;
	base: number;
	blocks: ScheduleBlock[];
}

/** the brain: each part has its own switch, and it starts in the trial mode */
export interface BrainSettings {
	enabled: boolean;
	/** decides and writes down what it would do, sends nothing */
	dryRun: boolean;
	/** °C below the target before a warm room asks for heat again */
	hysteresis: number;
	/** at most one command per device in this many minutes (open windows and frost excepted) */
	minMinutes: number;
	/** a valve's setpoint when its room is warm (its lowest is used if higher) */
	closedTemp: number;
	/** an open valve is set this much above the room's target */
	openOffset: number;
	/** the main zone when no room asks for heat */
	ecoTemp: number;
	/** the main zone follows the rooms */
	house: boolean;
	/** an open window closes the room's valves */
	windows: boolean;
	/** minutes a window must stay open before the room counts as open (0 = at once) */
	windowDelay: number;
	/** no room is ever aimed lower */
	frostTemp: number;
	/** the house mode lowers the rooms: away to awayTemp, vacation to vacationTemp */
	followMode: boolean;
	awayTemp: number;
	vacationTemp: number;
}

export interface PresetTarget {
	entity_id: string;
	temperature?: number;
	hvac_mode?: string;
}

export interface Preset {
	id: string;
	name: string;
	icon?: string;
	targets: PresetTarget[];
}

export interface Settings {
	locale: Locale;
	theme: string;
	notifyServices: string[];
	systemAlerts: boolean;
	entities: SystemEntities;
	rooms: Room[];
	presets: Preset[];
	/** a sensor older than this many minutes is left out of a room's temperature */
	staleMinutes: number;
	/** advice to air a room that is too humid (when outside is drier) or has high CO₂ */
	airingAlerts: boolean;
	/** % relative humidity */
	humidityLimit: number;
	/** ppm */
	co2Limit: number;
	/** a warning when a room or a spot below falls under frostLimit */
	frostAlerts: boolean;
	/** °C */
	frostLimit: number;
	/** spots that aren't rooms but must not freeze: a garage, a cellar, the boiler room */
	frostSensors: string[];
	/** warnings about the equipment: valves, batteries, water pressure, the boiler, a room not warming */
	healthAlerts: boolean;
	/** % at or below which a valve's battery is low */
	batteryLimit: number;
	/** where the energy comes from: HA meters' statistics, or Vaillant's own figures (myPyllant) */
	energySource: 'meters' | 'vaillant';
	/** kWh meters of the heating (heat pump / boiler; gas in kWh) */
	heatingEnergy: string[];
	/** €/kWh, 0 = no cost shown */
	energyPrice: number;
	/** °C the house is heated to, for degree-days */
	hddBase: number;
	/** the weekly report: day (1 = Monday … 7 = Sunday) and hour */
	report: { enabled: boolean; weekday: number; hour: number };
	brain: BrainSettings;
	/** how hard the assistant thinks: low is quick and cheap, high for harder questions */
	aiEffort: 'low' | 'medium' | 'high';
	/** weekly schedules by room id */
	schedules: Record<string, RoomSchedule>;
	/** Pregled's panels and cards, in order; empty = the default layout (src/lib/overview.ts) */
	overview: OverviewBlock[];
}

/** a panel with its cards, or a card on its own */
export type OverviewBlock = { group: string; title?: string; items: string[] } | { item: string };

/** defaults from Bastion HA's heating card, so the first start shows the same house */
export const DEFAULT_SETTINGS: Settings = {
	locale: 'hr',
	theme: 'adaptive-ember',
	notifyServices: [],
	systemAlerts: true,
	entities: {
		zone: 'climate.slameks_residence_zone_1_circuit_0_climate',
		ac: 'climate.slamek_melcloudhome_eed5_1ccc_climate',
		flow: 'sensor.slameks_residence_circuit_0_current_flow_temperature',
		outdoor: 'sensor.slameks_residence_outdoor_temperature',
		pressure: 'sensor.slameks_residence_system_water_pressure',
		curve: 'sensor.slameks_residence_circuit_0_heating_curve',
		dhw: 'sensor.slameks_residence_domestic_hot_water_0_current_special_function',
		indoor: 'sensor.slameks_residence_zone_1_circuit_0_current_temperature',
		mode: DEFAULT_MODE_ENTITY
	},
	rooms: [
		{
			id: 'living',
			name: 'Dnevni boravak',
			icon: 'mdi:sofa-outline',
			sensors: ['sensor.slameks_residence_zone_1_circuit_0_current_temperature'],
			aggregation: 'mean',
			trvs: [],
			windows: []
		},
		{
			id: 'bedroom',
			name: 'Soba',
			icon: 'mdi:bed-outline',
			sensors: ['sensor.senzor_soba_temperature'],
			aggregation: 'mean',
			trvs: [],
			windows: []
		},
		{
			id: 'office',
			name: 'Ured',
			icon: 'mdi:desk',
			sensors: ['sensor.senzor_ured_temperature'],
			aggregation: 'mean',
			trvs: [],
			windows: []
		}
	],
	presets: [],
	staleMinutes: 90,
	airingAlerts: true,
	humidityLimit: 60,
	co2Limit: 1000,
	frostAlerts: true,
	frostLimit: 10,
	frostSensors: [],
	healthAlerts: true,
	batteryLimit: 20,
	energySource: 'meters',
	heatingEnergy: [],
	energyPrice: 0,
	hddBase: 18,
	report: { enabled: true, weekday: 1, hour: 8 },
	brain: {
		enabled: false,
		dryRun: true,
		hysteresis: 0.3,
		minMinutes: 15,
		closedTemp: 5,
		openOffset: 2,
		ecoTemp: 17,
		house: true,
		windows: true,
		windowDelay: 2,
		frostTemp: 7,
		followMode: true,
		awayTemp: 17,
		vacationTemp: 12
	},
	aiEffort: 'medium',
	schedules: {},
	overview: []
};

/** an entity as Home Assistant reports it */
export interface HaState {
	entity_id: string;
	state: string;
	attributes: Record<string, any>;
	last_changed?: string;
	last_updated?: string;
	/** HA 2024.3+: also set when a sensor reports the same value again */
	last_reported?: string;
}

export interface SensorReading {
	entity: string;
	value?: number;
	/** too old, unavailable or not a number: left out */
	stale: boolean;
}

export interface RoomReading {
	roomId: string;
	/** the room's temperature from its sensors, combined */
	value?: number;
	used: SensorReading[];
	/** what the room's thermostat(s) measure, to compare */
	thermostat?: number;
	/** the target its valves (or the main zone) are set to */
	target?: number;
	/** a valve or the main zone is heating it right now */
	heating: boolean;
	/** its valves ask for heat, but the central heating is off or idle */
	waiting: boolean;
	/** a valve, the main thermostat or an AC heats it; else only its temperature is known */
	controlled: boolean;
	/** no sensor reported lately: the value is the last one heard */
	old: boolean;
	humidity?: number;
	windowOpen: boolean;
	/** since when (ms) the window that has been open longest is open: its last_changed */
	windowOpenSince?: number;
}

export interface Status {
	ha: boolean;
}

export type AlertKind = 'airing' | 'cold' | 'valve' | 'battery' | 'pressure' | 'boiler' | 'stalled';

export interface Alert {
	key: string;
	kind: AlertKind;
	/** the room's name or the spot's */
	name: string;
	/** i18n key and its values */
	message: string;
	vars: Record<string, string>;
	since: number;
}

/** one thing the brain did, or in the trial mode would have done */
export interface Decision {
	at: number;
	entity: string;
	kind: 'trv' | 'zone';
	roomId?: string;
	temperature: number;
	reason: string;
	vars: Record<string, string>;
	dry: boolean;
	error?: string;
}

export interface BrainPlan {
	roomId: string;
	managed: boolean;
	target?: number;
	source?: 'schedule' | 'override' | 'away' | 'vacation';
	until?: number;
	calling: boolean;
	reason: string;
	vars: Record<string, string>;
}

export interface BrainStatus {
	enabled: boolean;
	dryRun: boolean;
	plans: BrainPlan[];
	recent: Decision[];
}

export type LiveMessage =
	| { kind: 'brain'; brain: BrainStatus }
	| { kind: 'alerts'; alerts: Alert[] }
	| { kind: 'status'; status: Status }
	| { kind: 'states'; states: Record<string, HaState> }
	| { kind: 'notice'; title: string; message: string; alert?: boolean };

/** a valve as the health page shows it */
export interface ValveReport {
	entity: string;
	roomId: string;
	battery?: number;
	batteryLow: boolean;
	lastSeen?: number;
	offline: boolean;
	notResponding?: { asked: number; actual?: number; since: number };
}

/** how a room heated over the last week */
export interface RoomStats {
	roomId: string;
	/** °C/h while it heats (median); none without enough heating */
	rate?: number;
	/** heating stretches it was measured on */
	runs: number;
	/** hours its valves (or the zone / AC) heated in the last 24 h */
	hours24: number;
	/** per day, over the last 7 days */
	hoursDay: number;
}

export interface Diagnostics {
	valves: ValveReport[];
	quota?: { calls: number; limit: number; projected?: number; used: number };
	rooms: RoomStats[];
	at: number;
}

/** a change the assistant asked for; nothing happens until the user presses Potvrdi */
export interface Proposal {
	id: string;
	kind: 'schedule' | 'target';
	roomId: string;
	roomName: string;
	/** one line: what changes */
	label: string;
	reason: string;
	schedule?: RoomSchedule;
	/** the schedule before, to show what changes */
	before?: RoomSchedule;
	temperature?: number;
	created: number;
	expires: number;
	conversationId?: string;
	status: 'waiting' | 'done' | 'rejected' | 'expired' | 'failed';
	error?: string;
}
