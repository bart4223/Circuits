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
  width: 6,
  height: 8,
  pins: [{ name: "plus", x: 6, y: 2 }, { name: "minus", x: 6, y: 6 }],
  settings: { volts: 9, ohms: 0.5, on: true },
  elements: ([plus, minus], s) => [{ kind: "source", plus, minus, volts: s.on ? Number(s.volts) : 0, ohms: Number(s.ohms) }],
};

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
  [RESISTOR, LED, SUPPLY, GROUND, BREADBOARD].map((module) => [module.type, module]),
);
