import { DIODE as SILICON, LED_MODELS, ledColor } from "./led.ts";
import type { ModuleType, Settings } from "./module.ts";
import { CHIPS } from "./chips.ts";
import { DEVICES } from "./devices.ts";
import { transistorCurrents } from "./solver.ts";

export const RESISTOR: ModuleType = {
  type: "resistor",
  pluggable: true,
  width: 4,
  height: 2,
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }],
  settings: { ohms: 330, watts: 0.25 },
  elements: ([a, b], s) => [{ kind: "resistor", a, b, ohms: Number(s.ohms) }],
  loads: ({ volts, currents }, s) => [{ what: "power", ratio: Math.abs((volts[0] - volts[1]) * currents[0]) / Number(s.watts) }],
};

/** The wiper divides the track. It never gets quite to the end, so that no section is a dead short. */
export const potSections = (ohms: number, position: number): [number, number] =>
  [Math.max(1, ohms * position / 100), Math.max(1, ohms * (1 - position / 100))];

export const POT: ModuleType = {
  type: "pot",
  pluggable: true,
  width: 4,
  height: 2,
  // the wiper comes last: the two ends give the length of the part
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }, { name: "wiper", x: 2, y: 0 }],
  settings: { ohms: 10000, position: 50, watts: 0.25, paint: "blue" },
  elements: ([a, b, wiper], s) => {
    const [first, second] = potSections(Number(s.ohms), Number(s.position));
    return [{ kind: "resistor", a, b: wiper, ohms: first }, { kind: "resistor", a: wiper, b, ohms: second }];
  },
  // the track stands as much current in a short section as in the whole of it
  loads: ({ currents }, s) => [{ what: "power", ratio: Math.max(...currents.map((i) => i * i)) * Number(s.ohms) / Number(s.watts) }],
};

export const LED: ModuleType = {
  type: "led",
  pluggable: true,
  width: 2,
  height: 2,
  pins: [{ name: "anode", x: 0, y: 1 }, { name: "cathode", x: 2, y: 1 }],
  settings: { color: "red", reverseVolts: 5 },
  elements: ([anode, cathode], s) => [{ kind: "diode", anode, cathode, model: LED_MODELS[ledColor(s.color)] }],
  loads: ({ volts, currents }, s) => [
    { what: "current", ratio: currents[0] / LED_MODELS[ledColor(s.color)].maxCurrent },
    { what: "reverse voltage", ratio: (volts[1] - volts[0]) / Number(s.reverseVolts) },
  ],
};

export const SUPPLY: ModuleType = {
  type: "supply",
  upright: true,
  width: 6,
  height: 8,
  pins: [{ name: "plus", x: 6, y: 2 }, { name: "minus", x: 6, y: 6 }],
  settings: { volts: 9, limit: 1, ohms: 0.5, on: true, paint: "grey", swapped: false, left: false, size: 1 },
  elements: ([plus, minus], s) =>
    [{ kind: "source", plus, minus, volts: s.on ? Number(s.volts) : 0, ohms: Number(s.ohms), limit: Number(s.limit) }],
};

/** Batteries have no limit, only a resistance inside, and suffer if more than `amps` flows. */
export const CELLS = {
  "1.5V": { name: "1.5 V AA", volts: 1.5, ohms: 0.2, amps: 3 },
  "4.5V": { name: "4.5 V flat", volts: 4.5, ohms: 0.5, amps: 2 },
  "9V": { name: "9 V block", volts: 9, ohms: 2, amps: 1 },
};
export type Cell = keyof typeof CELLS;

export const BATTERY: ModuleType = {
  type: "battery",
  upright: true,
  width: 4,
  height: 6,
  pins: [{ name: "plus", x: 1, y: 0 }, { name: "minus", x: 3, y: 0 }],
  settings: { cell: "9V", paint: "grey", swapped: false, size: 1 },
  elements: ([plus, minus], s) => {
    const { volts, ohms } = CELLS[s.cell as Cell];
    return [{ kind: "source", plus, minus, volts, ohms }];
  },
  loads: ({ currents }, s) => [{ what: "current", ratio: Math.abs(currents[0]) / CELLS[s.cell as Cell].amps }],
};

export const METER_MODES = ["volts", "amps", "ohms"];
export const METER = { inputOhms: 1e7, shuntOhms: 0.1, fuseAmps: 0.4, testVolts: 1, testOhms: 1000 };

export const MULTIMETER: ModuleType = {
  type: "meter",
  upright: true,
  width: 6,
  height: 8,
  pins: [{ name: "v", x: 5, y: 8 }, { name: "com", x: 1, y: 8 }],
  settings: { mode: "volts", paint: "grey", swapped: false, size: 1 },
  elements: ([a, b], s) => {
    // to measure a resistance it drives a small current through it
    if (s.mode === "ohms") return [{ kind: "source", plus: a, minus: b, volts: METER.testVolts, ohms: METER.testOhms }];
    return [{ kind: "resistor", a, b, ohms: s.mode === "amps" ? METER.shuntOhms : METER.inputOhms }];
  },
  loads: ({ currents }, s) => [{ what: "current", ratio: s.mode === "amps" ? Math.abs(currents[0]) / METER.fuseAmps : 0 }],
};

/** What the display shows as a number in the unit of its mode, Infinity for out of range. */
export function meterValue(mode: string, volts: number, current: number): number {
  if (mode === "volts") return volts;
  if (mode === "amps") return current;
  const ohms = volts / current;
  // a negative value means that there is a voltage from outside
  return current > 0 && ohms > 2e7 ? Infinity : ohms;
}

export const GROUND: ModuleType = {
  type: "ground",
  pluggable: true,
  width: 2,
  height: 2,
  pins: [{ name: "gnd", x: 1, y: 0 }],
  settings: {},
  elements: () => [],
};

export const CAPACITOR: ModuleType = {
  type: "capacitor",
  pluggable: true,
  width: 2,
  height: 2,
  pins: [{ name: "plus", x: 0, y: 1 }, { name: "minus", x: 2, y: 1 }],
  settings: { farads: 1e-4, rating: 25 },
  elements: ([a, b], s) => [{ kind: "capacitor", a, b, farads: Number(s.farads), volts: 0 }],
  loads: ({ volts }, s) => [
    { what: "voltage", ratio: Math.abs(volts[0] - volts[1]) / Number(s.rating) },
    // from 1 µF on it is an electrolytic one, which does not like to be the wrong way round
    { what: "reverse voltage", ratio: isPolar(s) ? volts[1] - volts[0] : 0 },
  ],
};
export const isPolar = (settings: Settings) => Number(settings.farads) >= 1e-6;

export const SWITCH: ModuleType = {
  type: "switch",
  pluggable: true,
  width: 4,
  height: 2,
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }],
  settings: { closed: false, paint: "grey" },
  elements: ([a, b], s) => [{ kind: "switch", a, b, closed: !!s.closed }],
  loads: ({ currents }) => [{ what: "current", ratio: Math.abs(currents[0]) / SWITCH_AMPS.switch }],
};
/** What the contacts stand. */
export const SWITCH_AMPS = { switch: 2, button: 0.5 };

/** Closed only as long as it is held down. */
export const BUTTON: ModuleType = {
  ...SWITCH,
  type: "button",
  settings: { pressed: false, paint: "red" },
  elements: ([a, b], s) => [{ kind: "switch", a, b, closed: !!s.pressed }],
  loads: ({ currents }) => [{ what: "current", ratio: Math.abs(currents[0]) / SWITCH_AMPS.button }],
};

/** What one contact of a DIP switch stands, far less than a toggle switch. */
export const DIP_AMPS = 0.1;

/** Switches side by side in a DIP package: "a1" and "b1" are the two ends of the first one, "s1" closes it. */
const dipSwitch = (contacts: number): ModuleType => {
  const row = Array.from({ length: contacts }, (_, i) => i);
  return {
    type: `dip${contacts}`,
    pluggable: true,
    contacts,
    width: contacts - 1,
    height: 3,
    pins: [...row.map((i) => ({ name: `a${i + 1}`, x: i, y: 3 })), ...row.map((i) => ({ name: `b${i + 1}`, x: i, y: 0 }))],
    settings: { ...Object.fromEntries(row.map((i) => [`s${i + 1}`, false])), paint: "red" },
    elements: (nets, s) => row.map((i) => ({ kind: "switch" as const, a: nets[i], b: nets[contacts + i], closed: !!s[`s${i + 1}`] })),
    loads: ({ currents }) => [{ what: "current", ratio: Math.max(...currents.map(Math.abs)) / DIP_AMPS }],
  };
};
export const DIP_SWITCHES = [dipSwitch(4), dipSwitch(8)];

/** LEDs side by side in one package: "a1" and "k1" are anode and cathode of the first one. */
const ledBar = (segments: number): ModuleType => {
  const row = Array.from({ length: segments }, (_, i) => i);
  return {
    type: `bar${segments}`,
    pluggable: true,
    segments,
    width: segments - 1,
    height: 3,
    pins: [...row.map((i) => ({ name: `a${i + 1}`, x: i, y: 3 })), ...row.map((i) => ({ name: `k${i + 1}`, x: i, y: 0 }))],
    settings: { color: "red" },
    elements: (nets, s) => row.map((i) => ({ kind: "diode" as const, anode: nets[i], cathode: nets[segments + i], model: LED_MODELS[ledColor(s.color)] })),
    // of one segment: its anode, its cathode and its current
    loads: ({ volts, currents }, s) => [
      { what: "current", ratio: currents[0] / LED_MODELS[ledColor(s.color)].maxCurrent },
      { what: "reverse voltage", ratio: (volts[1] - volts[0]) / 5 },
    ],
  };
};
export const LED_BARS = [ledBar(8), ledBar(10)];

export const WAVES = ["square", "sine", "triangle"];

/** The voltage of a function generator: offset plus or minus its amplitude. */
export function wave(shape: string, hz: number, amplitude: number, offset: number, seconds: number): number {
  const phase = (seconds * hz) % 1;
  const value = shape === "square" ? (phase < 0.5 ? 1 : -1)
    : shape === "sine" ? Math.sin(2 * Math.PI * phase)
    : 1 - 4 * Math.abs(((phase + 0.25) % 1) - 0.5);
  return offset + amplitude * value;
}

/** What the output of the generator can deliver. */
export const GENERATOR_AMPS = 0.15;

/** The ranges of the generator, in Hz. */
export const RANGES = [1, 1000, 1e6];
export const MAX_HZ = 1e7;
export const rangeOf = (hz: number): number => (hz >= 1e6 ? 1e6 : hz >= 1000 ? 1000 : 1);
/** The smallest and largest number that can be set in a range. */
export const rangeLimits = (range: number): [number, number] => [range === 1 ? 0.1 : 1, range === 1e6 ? MAX_HZ / range : 999];

export const GENERATOR: ModuleType = {
  type: "generator",
  upright: true,
  width: 6,
  height: 9,
  pins: [{ name: "out", x: 6, y: 2 }, { name: "gnd", x: 6, y: 6 }],
  settings: { wave: "square", hz: 1, amplitude: 2.5, offset: 2.5, on: true, paint: "grey", swapped: false, left: false, size: 1 },
  elements: ([plus, minus]) => [{ kind: "source", plus, minus, volts: 0, ohms: 50 }],
  drive: (s, seconds) => (s.on ? wave(String(s.wave), Number(s.hz), Number(s.amplitude), Number(s.offset), seconds) : 0),
  loads: ({ currents }) => [{ what: "current", ratio: Math.abs(currents[0]) / GENERATOR_AMPS }],
};

/** Seconds per division and volts per division that can be chosen. */
export const TIMEBASES = [1e-7, 2e-7, 1e-6, 5e-6, 2e-5, 1e-4, 2e-4, 0.001, 0.002, 0.005, 0.02, 0.1, 0.5, 1];
export const VDIVS = [0.5, 1, 2, 5, 10];

export const SCOPE: ModuleType = {
  type: "scope",
  upright: true,
  width: 12,
  height: 12,
  pins: [{ name: "ch1", x: 2, y: 12 }, { name: "ch2", x: 6, y: 12 }, { name: "gnd", x: 10, y: 12 }],
  // on1, on2: whether a channel is shown; its input stays connected either way
  // swapped: CH2 comes before CH1, left: GND is the first socket instead of the last
  settings: { timebase: 0.02, vdiv1: 2, vdiv2: 2, on1: true, on2: true, trace1: "yellow", trace2: "cyan", paint: "grey", swapped: false, left: false, size: 1 },
  arrange: ({ swapped, left }) => {
    const at = (slot: number) => ({ x: 2 + 4 * slot, y: 12 });
    const first = left ? 1 : 0;
    return [at(first + (swapped ? 1 : 0)), at(first + (swapped ? 0 : 1)), at(left ? 0 : 2)];
  },
  elements: ([a, b, gnd]) => [
    { kind: "resistor", a, b: gnd, ohms: METER.inputOhms },
    { kind: "resistor", a: b, b: gnd, ohms: METER.inputOhms },
  ],
};

/** Instruments can be drawn larger or smaller. */
export const SIZES = [0.75, 1, 1.25, 1.5, 1.75, 2];

export const DIODE: ModuleType = {
  type: "diode",
  pluggable: true,
  width: 4,
  height: 2,
  pins: [{ name: "anode", x: 0, y: 1 }, { name: "cathode", x: 4, y: 1 }],
  settings: { reverseVolts: 75 },
  elements: ([anode, cathode]) => [{ kind: "diode", anode, cathode, model: SILICON }],
  loads: ({ volts, currents }, s) => [
    { what: "current", ratio: currents[0] / SILICON.maxCurrent },
    { what: "reverse voltage", ratio: (volts[1] - volts[0]) / Number(s.reverseVolts) },
  ],
};

export const TRANSISTOR_LIMITS = { amps: 0.2, watts: 0.5, reverseBaseVolts: 6 };

/** The pins are collector, emitter and base: the outer two give the length of the part. */
const transistor = (type: "npn" | "pnp", sign: 1 | -1): ModuleType => ({
  type,
  pluggable: true,
  width: 2,
  height: 2,
  pins: [{ name: "c", x: 0, y: 1 }, { name: "e", x: 2, y: 1 }, { name: "b", x: 1, y: 1 }],
  settings: {},
  elements: ([c, e, b]) => [{ kind: "transistor", c, b, e, sign }],
  loads: ({ volts: [c, e, b] }) => {
    const { collector, base } = transistorCurrents(sign, c, b, e);
    return [
      { what: "current", ratio: Math.max(Math.abs(collector), Math.abs(base)) / TRANSISTOR_LIMITS.amps },
      { what: "power", ratio: Math.abs((c - e) * collector + (b - e) * base) / TRANSISTOR_LIMITS.watts },
      { what: "reverse voltage", ratio: (sign * (e - b)) / TRANSISTOR_LIMITS.reverseBaseVolts },
    ];
  },
});
export const NPN = transistor("npn", 1);
export const PNP = transistor("pnp", -1);

/** A light dependent resistor: 1 MΩ in the dark, 200 Ω in bright light. */
export const ldrOhms = (light: number): number => 1e6 * (200 / 1e6) ** (light / 100);

export const LDR: ModuleType = {
  type: "ldr",
  pluggable: true,
  width: 4,
  height: 2,
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }],
  settings: { light: 50, watts: 0.25 },
  elements: ([a, b], s) => [{ kind: "resistor", a, b, ohms: ldrOhms(Number(s.light)) }],
  loads: ({ volts, currents }, s) => [{ what: "power", ratio: Math.abs((volts[0] - volts[1]) * currents[0]) / Number(s.watts) }],
};

export const COLUMNS = 30;
/** Height of every row of holes. The five rows above and below the trough are connected column by column. */
export const ROWS = { tp: 1, tn: 2, a: 4, b: 5, c: 6, d: 7, e: 8, f: 11, g: 12, h: 13, i: 14, j: 15, bp: 17, bn: 18 };

const columns = Array.from({ length: COLUMNS }, (_, i) => i + 1);
const holes = Object.entries(ROWS).flatMap(([row, y]) => columns.map((x) => ({ name: `${row}${x}`, x, y })));

export const BREADBOARD: ModuleType = {
  type: "breadboard",
  width: COLUMNS + 1,
  height: 19,
  pins: holes,
  settings: { paint: "grey" },
  holes: true,
  strips: [
    ...["tp", "tn", "bp", "bn"].map((rail) => columns.map((x) => `${rail}${x}`)),
    ...["abcde", "fghij"].flatMap((rows) => columns.map((x) => [...rows].map((row) => `${row}${x}`))),
  ],
  elements: () => [],
};

export const CATALOG: Record<string, ModuleType> = Object.fromEntries(
  [...CHIPS, ...DEVICES, RESISTOR, POT, LDR, DIODE, NPN, PNP, CAPACITOR, SWITCH, ...DIP_SWITCHES, BUTTON, LED, ...LED_BARS, GENERATOR, SCOPE, SUPPLY, BATTERY, MULTIMETER, GROUND, BREADBOARD].map((module) => [module.type, module]),
);
