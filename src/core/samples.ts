import { WIRE_COLORS, firstBoard, type Board, type BoardModule, type Rotation } from "./board.ts";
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

export const SAMPLES: Sample[] = [
  { id: "first", name: "First light", hint: "One resistor, one LED. Try other values for r1.", board: firstBoard() },
  {
    id: "breadboard", name: "On the breadboard", hint: "Drag r1 or d1 to other holes. Move the breadboard and they come along.",
    board: board(
      [part("psu1", "supply", 2, 3), part("bb1", "breadboard", 12, 1), part("r1", "resistor", 17, 6), part("d1", "led", 21, 7)],
      [["psu1.plus", "bb1.tp1", "red"], ["psu1.minus", "bb1.tn1", "blue"], ["bb1.tp5", "bb1.a5", "red"], ["bb1.a11", "bb1.tn11", "blue"]],
    ),
  },
  {
    id: "series", name: "Two LEDs in series", hint: "The same current flows through both, their voltages add up.",
    board: board(
      [part("psu1", "supply", 2, 3), part("r1", "resistor", 12, 4, { ohms: 220 }), part("d1", "led", 20, 4), part("d2", "led", 27, 4)],
      [["psu1.plus", "r1.a", "red"], ["r1.b", "d1.anode", "yellow"], ["d1.cathode", "d2.anode", "green"], ["d2.cathode", "psu1.minus", "blue"]],
    ),
  },
  {
    id: "parallel", name: "Two LEDs in parallel", hint: "Each LED has its own resistor, so one does not care about the other.",
    board: board(
      [
        part("psu1", "supply", 2, 3), part("r1", "resistor", 12, 3, { ohms: 470 }), part("d1", "led", 21, 3),
        part("r2", "resistor", 12, 8, { ohms: 1000 }), part("d2", "led", 21, 8),
      ],
      [
        ["psu1.plus", "r1.a", "red"], ["r1.b", "d1.anode", "yellow"], ["d1.cathode", "psu1.minus", "blue"],
        ["psu1.plus", "r2.a", "red"], ["r2.b", "d2.anode", "green"], ["d2.cathode", "psu1.minus", "blue"],
      ],
    ),
  },
  {
    id: "divider", name: "Voltage divider", hint: "Select r1 and r2: 9 V split into 6 V and 3 V.",
    board: board(
      [
        part("psu1", "supply", 2, 3), part("r1", "resistor", 13, 3, { ohms: 2200 }, 1),
        part("r2", "resistor", 13, 9, { ohms: 1000 }, 1), part("gnd1", "ground", 13, 15),
      ],
      [["psu1.plus", "r1.a", "red"], ["r1.b", "r2.a", "yellow"], ["r2.b", "psu1.minus", "blue"], ["r2.b", "gnd1.gnd", "black"]],
    ),
  },
  {
    id: "stacked", name: "Two supplies", hint: "Two supplies in series give 18 V. Switch one off.",
    board: board(
      [part("psu1", "supply", 2, 2), part("psu2", "supply", 2, 12), part("r1", "resistor", 13, 3, { ohms: 820 }), part("d1", "led", 22, 3)],
      [["psu1.plus", "r1.a", "red"], ["r1.b", "d1.anode", "yellow"], ["psu1.minus", "psu2.plus", "orange"], ["d1.cathode", "psu2.minus", "blue"]],
    ),
  },
  {
    id: "burn", name: "Too much", hint: "47 Ω is far too little: switch the supply on and watch the LED, then pick a better value and press Replace.",
    board: board(
      [part("psu1", "supply", 2, 3, { on: false }), part("r1", "resistor", 12, 4, { ohms: 47 }), part("d1", "led", 21, 4)],
      [["psu1.plus", "r1.a", "red"], ["r1.b", "d1.anode", "yellow"], ["d1.cathode", "psu1.minus", "blue"]],
    ),
  },
];
