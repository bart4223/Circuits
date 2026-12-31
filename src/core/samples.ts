import { WIRE_COLORS, type Board, type BoardModule, type Rotation } from "./board.ts";
import { CATALOG } from "./catalog.ts";
import type { Settings } from "./module.ts";

export interface Sample {
  id: string;
  name: string;
  /** What to look at or to try. */
  hint: string;
  board: Board;
}

const part = (id: string, type: string, x: number, y: number, settings: Settings = {}, rotation: Rotation = 0): BoardModule =>
  ({ id, type, x, y, rotation, settings: { ...CATALOG[type].settings, ...settings } });

const board = (modules: BoardModule[], wires: [string, string, string][]): Board => ({
  modules,
  wires: wires.map(([from, to, color]) => ({ from, to, color: WIRE_COLORS.indexOf(color) })),
});

/** A supply at the left, its poles wired to the rails of a breadboard. */
const supply = part("psu1", "supply", 2, 3);
const breadboard = part("bb1", "breadboard", 12, 1);
const RAILS: [string, string, string][] = [["psu1.plus", "bb1.tp1", "red"], ["psu1.minus", "bb1.tn1", "blue"]];

/** Parts plugged in so that the leg in column `column` of a row is their first one. */
const inRow = { a: 4, b: 5, c: 6, d: 7 };
const plug = (id: string, type: "resistor" | "led", row: keyof typeof inRow, column: number, settings: Settings = {}) =>
  part(id, type, breadboard.x + column, breadboard.y + inRow[row] - 1, settings);

/** Feeds column `from` from the plus rail and leads column `to` back to the minus rail. */
const feed = (from: number, to: number): [string, string, string][] =>
  [[`bb1.tp${from}`, `bb1.a${from}`, "red"], [`bb1.a${to}`, `bb1.tn${to}`, "blue"]];

const light = (ohms: number, on = true): Board =>
  board(
    [{ ...supply, settings: { ...supply.settings, on } }, breadboard, plug("r1", "resistor", "c", 5, { ohms }), plug("d1", "led", "d", 9)],
    [...RAILS, ...feed(5, 11)],
  );

export const SAMPLES: Sample[] = [
  {
    id: "first", name: "First light",
    hint: "Try other values for r1. Drag r1 or d1 to other holes, or move the breadboard.",
    board: light(330),
  },
  {
    id: "series", name: "Two LEDs in series", hint: "The same current flows through both, their voltages add up.",
    board: board(
      [supply, breadboard, plug("r1", "resistor", "c", 5, { ohms: 220 }), plug("d1", "led", "d", 9), plug("d2", "led", "c", 11)],
      [...RAILS, ...feed(5, 13)],
    ),
  },
  {
    id: "parallel", name: "Two LEDs in parallel", hint: "Each LED has its own resistor, so one does not care about the other.",
    board: board(
      [
        supply, breadboard,
        plug("r1", "resistor", "c", 5, { ohms: 470 }), plug("d1", "led", "d", 9),
        plug("r2", "resistor", "c", 16, { ohms: 1000 }), plug("d2", "led", "d", 20),
      ],
      [...RAILS, ...feed(5, 11), ...feed(16, 22)],
    ),
  },
  {
    id: "divider", name: "Voltage divider", hint: "Select r1 and r2: 9 V split into 6 V and 3 V.",
    board: board(
      [supply, breadboard, plug("r1", "resistor", "c", 5, { ohms: 2200 }), plug("r2", "resistor", "d", 9, { ohms: 1000 })],
      [...RAILS, ...feed(5, 13)],
    ),
  },
  {
    id: "stacked", name: "Two supplies", hint: "Two supplies in series give 18 V. Switch one off.",
    board: board(
      [
        part("psu1", "supply", 2, 2), part("psu2", "supply", 2, 12), breadboard,
        plug("r1", "resistor", "c", 5, { ohms: 820 }), plug("d1", "led", "d", 9),
      ],
      [["psu1.plus", "bb1.tp1", "red"], ["psu1.minus", "psu2.plus", "orange"], ["psu2.minus", "bb1.tn1", "blue"], ...feed(5, 11)],
    ),
  },
  {
    id: "burn", name: "Too much",
    hint: "47 Ω is far too little: switch the supply on and watch the LED, then pick a better value and press Replace.",
    board: light(47, false),
  },
];
