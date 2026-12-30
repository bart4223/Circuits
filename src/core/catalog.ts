import { RED_LED } from "./led.ts";
import type { ModuleType } from "./module.ts";

export const RESISTOR: ModuleType = {
  type: "resistor",
  width: 4,
  height: 2,
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }],
  settings: { ohms: 330, watts: 0.25 },
  elements: ([a, b], s) => [{ kind: "resistor", a, b, ohms: Number(s.ohms) }],
  loads: ({ volts, currents }, s) => [{ what: "power", ratio: Math.abs((volts[0] - volts[1]) * currents[0]) / Number(s.watts) }],
};

export const LED: ModuleType = {
  type: "led",
  width: 2,
  height: 2,
  pins: [{ name: "anode", x: 0, y: 1 }, { name: "cathode", x: 2, y: 1 }],
  settings: { reverseVolts: 5 },
  elements: ([anode, cathode]) => [{ kind: "diode", anode, cathode, model: RED_LED }],
  loads: ({ volts, currents }, s) => [
    { what: "current", ratio: currents[0] / RED_LED.maxCurrent },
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
  width: 2,
  height: 2,
  pins: [{ name: "gnd", x: 1, y: 0 }],
  settings: {},
  elements: () => [],
};

export const CATALOG: Record<string, ModuleType> = Object.fromEntries(
  [RESISTOR, LED, SUPPLY, GROUND].map((module) => [module.type, module]),
);
