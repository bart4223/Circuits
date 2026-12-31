import { LED_MODELS, type LedColor } from "./led.ts";
import type { ModuleType } from "./module.ts";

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
  settings: { ohms: 10000, position: 50, watts: 0.25 },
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
  elements: ([anode, cathode], s) => [{ kind: "diode", anode, cathode, model: LED_MODELS[s.color as LedColor] }],
  loads: ({ volts, currents }, s) => [
    { what: "current", ratio: currents[0] / LED_MODELS[s.color as LedColor].maxCurrent },
    { what: "reverse voltage", ratio: (volts[1] - volts[0]) / Number(s.reverseVolts) },
  ],
};

export const SUPPLY: ModuleType = {
  type: "supply",
  upright: true,
  width: 6,
  height: 8,
  pins: [{ name: "plus", x: 6, y: 2 }, { name: "minus", x: 6, y: 6 }],
  settings: { volts: 9, limit: 1, ohms: 0.5, on: true, swapped: false, left: false },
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
  settings: { cell: "9V", swapped: false },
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
  settings: { mode: "volts", swapped: false },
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
  settings: {},
  holes: true,
  strips: [
    ...["tp", "tn", "bp", "bn"].map((rail) => columns.map((x) => `${rail}${x}`)),
    ...["abcde", "fghij"].flatMap((rows) => columns.map((x) => [...rows].map((row) => `${row}${x}`))),
  ],
  elements: () => [],
};

export const CATALOG: Record<string, ModuleType> = Object.fromEntries(
  [RESISTOR, POT, LED, SUPPLY, BATTERY, MULTIMETER, GROUND, BREADBOARD].map((module) => [module.type, module]),
);
