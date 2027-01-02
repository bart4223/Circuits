import { WIRE_COLORS, type Bend, type Board, type BoardModule, type Rotation } from "./board.ts";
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

const board = (modules: BoardModule[], wires: [string, string, string, Bend?][]): Board => ({
  modules,
  wires: wires.map(([from, to, color, bend]) => ({ from, to, color: WIRE_COLORS.indexOf(color), ...(bend ? { bend } : {}) })),
});

/** A supply at the left, its poles wired to the rails of a breadboard. */
const supply = part("psu1", "supply", 2, 3);
const breadboard = part("bb1", "breadboard", 12, 1);
/** Transistor circuits run on 5 V, their bases do not stand much more backwards. */
const fiveVolts = part("psu1", "supply", 2, 3, { volts: 5 });
const RAILS: [string, string, string][] = [["psu1.plus", "bb1.tp1", "red"], ["psu1.minus", "bb1.tn1", "blue"]];

/** Parts plugged in so that the leg in column `column` of a row is their first one. */
const inRow = { a: 4, b: 5, c: 6, d: 7, g: 12, h: 13, i: 14, j: 15 };
const plug = (id: string, type: "resistor" | "pot" | "led" | "capacitor" | "switch" | "button" | "diode" | "npn" | "pnp" | "ldr" | "lamp" | "buzzer", row: keyof typeof inRow, column: number, settings: Settings = {}) =>
  part(id, type, breadboard.x + column, breadboard.y + inRow[row] - 1, settings);

/** A chip across the trough, its pin 1 in row f of column `column`. */
const chip = (id: string, type: string, column: number, settings: Settings = {}) =>
  part(id, type, breadboard.x + column, breadboard.y + 8, settings);
/** The rails below the trough get the same voltage as those above. */
const BOTTOM_RAILS: [string, string, string, Bend?][] = [["bb1.tp28", "bb1.bp28", "red", [0, 0]], ["bb1.tn29", "bb1.bn29", "blue", [0, 0]]];

/** Feeds column `from` from the plus rail and leads column `to` back to the minus rail. */
const feed = (from: number, to: number): [string, string, string][] =>
  [[`bb1.tp${from}`, `bb1.a${from}`, "red"], [`bb1.a${to}`, `bb1.tn${to}`, "blue"]];

const named = (module: BoardModule, label: string): BoardModule => ({ ...module, label });

/** A meter above the breadboard with VΩA on the left, so that plus comes from the left. */
const meter = (id: string, label: string, x: number, mode = "volts") =>
  named(part(id, "meter", x, -8, { mode, swapped: true }), label);

/** Straight leads are easier to follow. */
const lead = (from: string, to: string, color: string): [string, string, string, Bend] => [from, to, color, [0, 0]];

/** Four contacts from plus, each with a pull-down resistor and an LED with its own series resistor. */
function dipBoard(): Board {
  const colors = ["red", "yellow", "green", "blue"];
  // where the LED of each output sits: two below the trough, two above
  const places = [["h", "i", "f", 12, "bn"], ["h", "i", "f", 21, "bn"], ["c", "d", "a", 12, "tn"], ["c", "d", "a", 21, "tn"]] as const;
  const from = ["j2", "j3", "g4", "h5"];
  return board(
    [
      named(fiveVolts, "Power"), breadboard,
      part("dip1", "dip4", breadboard.x + 2, breadboard.y + 8, { s1: true, s3: true }),
      ...(["g", "h", "i", "j"] as const).map((row, i) =>
        part(`r${i + 1}`, "resistor", breadboard.x + 2 + i, breadboard.y + "ghij".indexOf(row) + inRow.g - 1, { ohms: 10000 })),
      ...places.flatMap(([row, ledRow, , column], i) => [
        part(`r${i + 5}`, "resistor", breadboard.x + column, breadboard.y + inRow[row] - 1, { ohms: 330 }),
        part(`d${i + 1}`, "led", breadboard.x + column + 4, breadboard.y + inRow[ledRow] - 1, { color: colors[i] }),
      ]),
    ],
    [
      ...RAILS, ...BOTTOM_RAILS,
      ...[2, 3, 4, 5].map((c): [string, string, string] => [`bb1.tp${c}`, `bb1.a${c}`, "red"]),
      ...[6, 7, 8, 9].map((c): [string, string, string] => [`bb1.j${c}`, `bb1.bn${c}`, "blue"]),
      ...places.flatMap(([, , feedRow, column, ground], i): [string, string, string][] => [
        [`bb1.${from[i]}`, `bb1.${feedRow}${column}`, colors[i] === "blue" ? "violet" : "orange"],
        [`bb1.${ground === "bn" ? "j" : "a"}${column + 6}`, `bb1.${ground}${column + 6}`, "blue"],
      ]),
    ],
  );
}

/** A DIP switch drives the four analog switches, which decide what the 555 discharges through. */
function pitchBoard(): Board {
  const at = (type: string, id: string, row: keyof typeof inRow, column: number, settings: Settings) =>
    part(id, type, breadboard.x + column, breadboard.y + inRow[row] - 1, settings);
  const pulls = (["g", "h", "i", "j"] as const).map((_, i) =>
    part(`r${i + 1}`, "resistor", breadboard.x + 2 + i, breadboard.y + i + inRow.g - 1, { ohms: 10000 }));
  const pitches = [47000, 22000, 15000, 10000].map((ohms, i) =>
    part(`r${i + 5}`, "resistor", breadboard.x + 18 + i, breadboard.y + i + inRow.g - 1, { ohms }));
  return board(
    [
      named(fiveVolts, "Power"), breadboard,
      part("dip1", "dip4", breadboard.x + 2, breadboard.y + 8, { s1: true }),
      chip("u1", "analog", 11), chip("u2", "timer", 26), ...pulls, ...pitches,
      at("resistor", "r9", "c", 22, { ohms: 1000 }), at("capacitor", "c1", "c", 28, { farads: 1e-7 }),
      at("buzzer", "bz1", "h", 28, { sound: "passive" }),
    ],
    [
      ...RAILS, ["bb1.tp9", "bb1.bp10", "red", [0, 0]], ["bb1.tn10", "bb1.bn11", "blue", [0, 0]],
      // the DIP switch and its pull-downs
      ...[2, 3, 4, 5].map((c): [string, string, string] => [`bb1.tp${c}`, `bb1.a${c}`, "red"]),
      ...[6, 7, 8, 9].map((c): [string, string, string] => [`bb1.j${c}`, `bb1.bn${c}`, "blue"]),
      // its outputs close the analog switches
      ["bb1.j2", "bb1.a12", "yellow"], ["bb1.j3", "bb1.j15", "yellow"], ["bb1.g4", "bb1.j16", "yellow"], ["bb1.h5", "bb1.a13", "yellow"],
      ["bb1.tp11", "bb1.a11", "red"], ["bb1.j17", "bb1.bn17", "blue"],
      // one side of all four switches goes to DIS, the other sides each to a resistor
      ["bb1.j11", "bb1.j14", "green"], ["bb1.i14", "bb1.a14", "green"], ["bb1.b14", "bb1.a17", "green"], ["bb1.b17", "bb1.a27", "green"],
      ["bb1.j12", "bb1.j18", "violet"], ["bb1.j13", "bb1.f19", "violet"], ["bb1.a16", "bb1.f20", "violet"], ["bb1.a15", "bb1.f21", "violet"],
      // the resistors meet at THR, which is joined with TRG
      ["bb1.f22", "bb1.f23", "orange"], ["bb1.g23", "bb1.f24", "orange"], ["bb1.g24", "bb1.f25", "orange"], ["bb1.g25", "bb1.a28", "orange"],
      ["bb1.b28", "bb1.j27", "orange"],
      ["bb1.a22", "bb1.b27", "orange"], ["bb1.tp26", "bb1.a26", "red"], ["bb1.j26", "bb1.bn26", "blue"],
      ["bb1.a30", "bb1.tn30", "blue"], ["bb1.j30", "bb1.bn30", "blue"],
    ],
  );
}

/** A second breadboard below the first one. */
const lower = part("bb2", "breadboard", breadboard.x, breadboard.y + 21);

/** A 74HC595 with an LED bar and its resistors on a breadboard, powered from the rails. */
/** `clear` wires SRCLR to plus, without it the input is left to a Reset button. */
function shiftStage(bb: BoardModule, n: number, color: string, clear: boolean): { modules: BoardModule[]; wires: [string, string, string, Bend?][] } {
  const columns = Array.from({ length: 8 }, (_, i) => 12 + i);
  const at = (hole: string) => `${bb.id}.${hole}`;
  return {
    modules: [
      bb,
      part(`u${n}`, "shift", bb.x + 2, bb.y + 8),
      part(`bar${n}`, "bar8", bb.x + 12, bb.y + 8, { color }),
      // standing between the minus rail and row c, one for every cathode
      ...columns.map((c, i) => part(`r${n}${i + 1}`, "resistor", bb.x + c - 1, bb.y + 2, { ohms: 470 }, 1)),
    ],
    wires: [
      // QA leaves the chip at the top, QB to QH at the bottom
      [at("a3"), at("g12"), "green"],
      ...columns.slice(1).map((c, i): [string, string, string] => [at(`j${i + 2}`), at(`j${c}`), "green"]),
      [at("a2"), at("tp2"), "red"], ...(clear ? [[at("a8"), at("tp8"), "red"] as [string, string, string]] : []), [at("a5"), at("tn5"), "blue"], [at("j9"), at("bn9"), "blue"],
      [at("tp10"), at("bp10"), "red", [0, 0]], [at("tn11"), at("bn11"), "blue", [0, 0]],
    ],
  };
}

/** Two stages in a chain, the second one gets power, clocks and its data from the first. */
function shiftChain(modules: BoardModule[], wires: [string, string, string, Bend?][], clear = true): Board {
  const first = shiftStage(breadboard, 1, "red", clear);
  const second = shiftStage(lower, 2, "green", clear);
  return board(
    [named(fiveVolts, "Power"), ...first.modules, ...second.modules, ...modules],
    [
      ...RAILS, ...first.wires, ...second.wires,
      ["bb1.bp30", "bb2.tp30", "red"], ["bb1.bn29", "bb2.tn29", "blue"],
      ["bb1.a9", "bb2.a4", "yellow"], ["bb1.b7", "bb2.b7", "violet"], ["bb1.b6", "bb2.b6", "orange"],
      ...wires,
    ],
  );
}

function shiftByHand(): Board {
  // Data and Clock stand above the trough, Latch below it
  const button = (id: string, label: string, row: "c" | "h", column: number) => named(plug(id, "button", row, column), label);
  const pulls = [4, 7, 6].map((column, i) => part(`p${i + 1}`, "resistor", breadboard.x + column - 1, breadboard.y + 2, { ohms: 10000 }, 1));
  // SRCLR is held high by a resistor, Reset pulls it to 0 V
  const pullUp = part("p4", "resistor", breadboard.x + 7, breadboard.y + 1, { ohms: 10000 }, 1);
  return shiftChain(
    [button("btn1", "Data", "c", 21), button("btn2", "Clock", "c", 26), button("btn3", "Latch", "h", 21), button("btn4", "Reset", "h", 26), ...pulls, pullUp],
    [
      ["bb1.tp21", "bb1.a21", "red"], ["bb1.tp26", "bb1.a26", "red"], ["bb1.bp21", "bb1.j21", "red"],
      ["bb1.a25", "bb1.d4", "yellow", [0, 0]], ["bb1.a30", "bb1.d7", "violet", [0, 0]], ["bb1.j25", "bb1.d6", "orange", [0, 0]],
      ["bb1.j26", "bb1.d8", "white", [0, 0]], ["bb1.j30", "bb1.bn30", "blue"], ["bb1.c8", "bb2.b8", "white"],
    ],
    false,
  );
}

function shiftRunning(): Board {
  return shiftChain(
    [part("gen1", "generator", 2, 14, { wave: "square", hz: 4, amplitude: 2.5, offset: 2.5 }), part("u3", "inverter", breadboard.x + 22, breadboard.y + 8)],
    [
      // both clocks at once: the LEDs are one step behind the shift registers
      ["gen1.out", "bb1.d7", "violet"], ["gen1.out", "bb1.d6", "orange"], ["gen1.gnd", "bb1.bn1", "black"],
      ["bb2.j8", "bb1.j22", "white"], ["bb1.j23", "bb1.a4", "yellow"],
      ["bb1.a22", "bb1.tp22", "red"], ["bb1.j28", "bb1.bn28", "blue"],
    ],
  );
}

const light = (ohms: number, on = true): Board =>
  board(
    [
      named({ ...supply, settings: { ...supply.settings, on } }, "Power"), breadboard,
      named(plug("r1", "resistor", "c", 5, { ohms }), "Protect"), named(plug("d1", "led", "d", 9), "Lamp"),
    ],
    [...RAILS, ...feed(5, 11)],
  );

export const SAMPLES: Sample[] = [
  {
    id: "first", name: "First light",
    hint: "Try other values for Protect. Drag Protect or Lamp to other holes, or move the breadboard.",
    board: light(330),
  },
  {
    id: "series", name: "Two LEDs in series", hint: "The same current flows through both, their voltages add up.",
    board: board(
      [
        named(supply, "Power"), breadboard, named(plug("r1", "resistor", "c", 5, { ohms: 220 }), "Protect"),
        named(plug("d1", "led", "d", 9), "First"), named(plug("d2", "led", "c", 11), "Second"),
      ],
      [...RAILS, ...feed(5, 13)],
    ),
  },
  {
    id: "series-measured", name: "Series circuit, measured",
    hint: "One current flows everywhere, the voltages add up: U1 + U2 = U. Try other values for R1 and R2.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("r1", "resistor", "c", 8, { ohms: 1000 }), "R1"), named(plug("r2", "resistor", "c", 18, { ohms: 2200 }), "R2"),
        meter("dmm1", "I", 12, "amps"), meter("dmm2", "U1", 19), meter("dmm3", "U2", 29), meter("dmm4", "U", 36),
      ],
      [
        ...RAILS, lead("bb1.tp3", "dmm1.v", "red"), lead("dmm1.com", "bb1.a8", "red"),
        ["bb1.a12", "bb1.a18", "green"], ["bb1.a22", "bb1.tn22", "blue"],
        lead("dmm2.v", "bb1.b8", "yellow"), lead("dmm2.com", "bb1.b12", "black"),
        lead("dmm3.v", "bb1.b18", "orange"), lead("dmm3.com", "bb1.b22", "black"),
        ["dmm4.v", "dmm1.com", "violet", [0, 3]], lead("dmm4.com", "bb1.tn28", "black"),
      ],
    ),
  },
  {
    id: "parallel-measured", name: "Parallel circuit, measured",
    hint: "Both resistors get the same voltage, the currents add up: I1 + I2 = I. Try other values for R1 and R2.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("r1", "resistor", "c", 8, { ohms: 1000 }), "R1"), named(plug("r2", "resistor", "c", 18, { ohms: 2200 }), "R2"),
        meter("dmm1", "I", 12, "amps"), meter("dmm2", "I1", 19, "amps"), meter("dmm3", "I2", 29, "amps"), meter("dmm4", "U", 36),
      ],
      [
        ["psu1.plus", "dmm1.v", "red"], lead("dmm1.com", "bb1.tp3", "red"), ["psu1.minus", "bb1.tn1", "blue"],
        lead("bb1.tp8", "dmm2.v", "yellow"), lead("dmm2.com", "bb1.a8", "yellow"),
        lead("bb1.tp18", "dmm3.v", "orange"), lead("dmm3.com", "bb1.a18", "orange"),
        ["bb1.a12", "bb1.tn12", "blue"], ["bb1.a22", "bb1.tn22", "blue"],
        lead("dmm4.v", "bb1.tp27", "violet"), lead("dmm4.com", "bb1.tn28", "black"),
      ],
    ),
  },
  {
    id: "series-ohms", name: "Series resistance, ohmmeter",
    hint: "In series the resistances add up: R = R1 + R2. No supply: ohms are measured without power.",
    board: board(
      [
        breadboard,
        named(plug("r1", "resistor", "c", 4, { ohms: 1000 }), "R1"), named(plug("r2", "resistor", "c", 11, { ohms: 2200 }), "R2"),
        named(plug("r3", "resistor", "c", 18, { ohms: 1000 }), "R1"), named(plug("r4", "resistor", "c", 24, { ohms: 2200 }), "R2"),
        meter("dmm1", "R1", 15, "ohms"), meter("dmm2", "R2", 22, "ohms"), meter("dmm3", "R1 + R2", 32, "ohms"),
      ],
      [
        lead("dmm1.v", "bb1.a4", "red"), lead("dmm1.com", "bb1.a8", "black"),
        lead("dmm2.v", "bb1.a11", "red"), lead("dmm2.com", "bb1.a15", "black"),
        lead("dmm3.v", "bb1.a18", "red"), lead("dmm3.com", "bb1.a28", "black"),
        ["bb1.b22", "bb1.b24", "green"],
      ],
    ),
  },
  {
    id: "parallel-ohms", name: "Parallel resistance, ohmmeter",
    hint: "In parallel the total is smaller than each resistor: 1/R = 1/R1 + 1/R2. No supply: ohms are measured without power.",
    board: board(
      [
        breadboard,
        named(plug("r1", "resistor", "c", 4, { ohms: 1000 }), "R1"), named(plug("r2", "resistor", "c", 11, { ohms: 2200 }), "R2"),
        named(plug("r3", "resistor", "c", 18, { ohms: 1000 }), "R1"), named(plug("r4", "resistor", "c", 24, { ohms: 2200 }), "R2"),
        meter("dmm1", "R1", 15, "ohms"), meter("dmm2", "R2", 22, "ohms"), meter("dmm3", "R1 || R2", 29, "ohms"),
      ],
      [
        lead("dmm1.v", "bb1.a4", "red"), lead("dmm1.com", "bb1.a8", "black"),
        lead("dmm2.v", "bb1.a11", "red"), lead("dmm2.com", "bb1.a15", "black"),
        lead("dmm3.v", "bb1.a18", "red"), lead("dmm3.com", "bb1.a22", "black"),
        ["bb1.b18", "bb1.b24", "green", [0, -2.5]], ["bb1.b22", "bb1.b28", "yellow", [0, -1]],
      ],
    ),
  },
  {
    id: "parallel", name: "Two LEDs in parallel", hint: "Each LED has its own resistor, so one does not care about the other.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 470 }), "R bright"), named(plug("d1", "led", "d", 9), "Bright"),
        named(plug("r2", "resistor", "c", 16, { ohms: 1000 }), "R dim"), named(plug("d2", "led", "d", 20), "Dim"),
      ],
      [...RAILS, ...feed(5, 11), ...feed(16, 22)],
    ),
  },
  {
    id: "divider", name: "Voltage divider", hint: "9 V are split between Top and Bottom. The meter shows the share of Bottom, try other values.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 2200 }), "Top"), named(plug("r2", "resistor", "d", 9, { ohms: 1000 }), "Bottom"),
        named(part("dmm1", "meter", 24, -8), "Voltage"),
      ],
      [...RAILS, ...feed(5, 13), ["dmm1.v", "bb1.b9", "yellow", [0, 0]], ["dmm1.com", "bb1.b13", "black", [0, 0]]],
    ),
  },
  {
    id: "stacked", name: "Two supplies", hint: "Two supplies in series give 18 V. Switch one off.",
    board: board(
      [
        named(part("psu1", "supply", 2, 2), "First 9 V"), named(part("psu2", "supply", 2, 12), "Second 9 V"), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 1200 }), "Protect"), named(plug("d1", "led", "d", 9), "Lamp"),
      ],
      [["psu1.plus", "bb1.tp1", "red"], ["psu1.minus", "psu2.plus", "orange"], ["psu2.minus", "bb1.tn1", "blue"], ...feed(5, 11)],
    ),
  },
  {
    id: "dimmer", name: "Dimmer", hint: "Turn the knob of Dimmer: more resistance, less light.",
    board: board(
      [
        named(supply, "Power"), breadboard, named(plug("r1", "resistor", "c", 5, { ohms: 470 }), "Protect"),
        named(plug("p1", "pot", "d", 9, { ohms: 1000 }), "Dimmer"), named(plug("d1", "led", "d", 17), "Lamp"),
      ],
      [...RAILS, ...feed(5, 19), ["bb1.a11", "bb1.a17", "yellow"]],
    ),
  },
  {
    id: "measure", name: "Measuring", hint: "One meter measures the voltage across Protect, the other the current through everything.",
    board: board(
      [
        named(supply, "Power"), breadboard, named(plug("r1", "resistor", "c", 5, { ohms: 330 }), "Protect"),
        named(plug("d1", "led", "d", 9), "Lamp"),
        named(part("dmm2", "meter", 12, -8, { mode: "amps" }), "Current"), named(part("dmm1", "meter", 24, -8), "Voltage"),
      ],
      [
        ...RAILS, ["bb1.tp5", "dmm2.v", "red", [0, 0]], ["dmm2.com", "bb1.a5", "black", [0, 0]], ["bb1.a11", "bb1.tn11", "blue"],
        ["dmm1.v", "bb1.b5", "yellow", [0, 0]], ["dmm1.com", "bb1.b9", "black", [0, 0]],
      ],
    ),
  },
  {
    id: "ohms", name: "Ohmmeter", hint: "No power needed: the meter measures from one end of the track to the wiper. Turn the knob.",
    board: board(
      [breadboard, named(plug("p1", "pot", "d", 9, { ohms: 10000 }), "Track"), named(part("dmm1", "meter", 24, -8, { mode: "ohms" }), "Ohms")],
      [["dmm1.v", "bb1.b9", "red", [0, 0]], ["dmm1.com", "bb1.b11", "black", [0, 0]]],
    ),
  },
  {
    id: "limit", name: "Current limit", hint: "No resistor, and the LED survives: the supply allows only 15 mA. Turn up its A limit knob to see why that matters.",
    board: board(
      [named({ ...supply, settings: { ...supply.settings, limit: 0.015 } }, "Power"), breadboard, named(plug("d1", "led", "d", 9), "Lamp")],
      [...RAILS, ...feed(9, 11)],
    ),
  },
  {
    id: "battery", name: "On battery", hint: "A 9 V block instead of the supply. Select it to choose another battery.",
    board: board(
      [
        named(part("bat1", "battery", 4, 4), "Battery"), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 470 }), "Protect"), named(plug("d1", "led", "d", 9), "Lamp"),
      ],
      [["bat1.plus", "bb1.tp1", "red", [0, -3]], ["bat1.minus", "bb1.tn1", "blue", [0, -1.5]], ...feed(5, 11)],
    ),
  },
  {
    id: "charge", name: "Charging a capacitor",
    hint: "Close the switch and watch the scope: the capacitor charges. Open it and it discharges again, more slowly.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("s1", "switch", "c", 3), "Switch"), named(plug("r1", "resistor", "c", 9, { ohms: 10000 }), "Charge"),
        named(plug("c1", "capacitor", "c", 15), "C"), named(plug("r2", "resistor", "c", 19, { ohms: 47000 }), "Discharge"),
        part("osc1", "scope", 18, -12, { timebase: 0.5, vdiv1: 2, vdiv2: 2 }),
      ],
      [
        ...RAILS, ...feed(3, 17), lead("bb1.b7", "bb1.b9", "green"), lead("bb1.b13", "bb1.b15", "orange"),
        ["bb1.d15", "bb1.d19", "orange"], ["bb1.a23", "bb1.tn23", "blue"],
        ["osc1.ch1", "bb1.a15", "yellow"], ["osc1.ch2", "bb1.a9", "green"], ["osc1.gnd", "bb1.tn28", "black"],
      ],
    ),
  },
  {
    id: "afterglow", name: "Afterglow",
    hint: "Hold the red button: the LED lights up. Let go, and the capacitor keeps it glowing for a while.",
    board: board(
      [
        named(supply, "Power"), breadboard,
        named(plug("btn1", "button", "c", 3), "Push"), named(plug("c1", "capacitor", "c", 9, { farads: 1e-3 }), "Store"),
        named(plug("r1", "resistor", "c", 13, { ohms: 1000 }), "Protect"), named(plug("d1", "led", "d", 17), "Lamp"),
      ],
      [
        ...RAILS, ...feed(3, 19), lead("bb1.b7", "bb1.b9", "green"), ["bb1.a11", "bb1.tn11", "blue"],
        ["bb1.a9", "bb1.a13", "orange"],
      ],
    ),
  },
  {
    id: "blink", name: "Blinking",
    hint: "The function generator switches the LED on and off. Turn its Hz knob, or slow down time.",
    board: board(
      [
        part("gen1", "generator", 2, 3), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 330 }), "Protect"), named(plug("d1", "led", "d", 9), "Lamp"),
      ],
      [["gen1.out", "bb1.tp1", "red"], ["gen1.gnd", "bb1.tn1", "blue"], ...feed(5, 11)],
    ),
  },
  {
    id: "lowpass", name: "Low-pass filter",
    hint: "Yellow goes in, blue comes out rounded. Choose a sine and raise the frequency: the output gets smaller.",
    board: board(
      [
        part("gen1", "generator", 2, 3, { hz: 100 }), breadboard,
        named(plug("r1", "resistor", "c", 5, { ohms: 1000 }), "R"), named(plug("c1", "capacitor", "d", 9, { farads: 1e-6 }), "C"),
        part("osc1", "scope", 24, -12, { timebase: 0.002, vdiv1: 2, vdiv2: 2 }),
      ],
      [
        ["gen1.out", "bb1.tp1", "red"], ["gen1.gnd", "bb1.tn1", "blue"], ...feed(5, 11),
        ["osc1.ch1", "bb1.b5", "yellow"], ["osc1.ch2", "bb1.b9", "green"], ["osc1.gnd", "bb1.tn28", "black"],
      ],
    ),
  },
  {
    id: "rectifier", name: "Rectifier",
    hint: "The diode lets only the positive halves through, the capacitor fills the gaps. Pull it out and see.",
    board: board(
      [
        part("gen1", "generator", 2, 3, { wave: "sine", hz: 4, amplitude: 4, offset: 0 }), breadboard,
        named(plug("di1", "diode", "c", 5), "Diode"), named(plug("r1", "resistor", "c", 16, { ohms: 1000 }), "Load"),
        named(plug("c1", "capacitor", "c", 11, { farads: 1e-4 }), "Smooth"),
        part("osc1", "scope", 24, -12, { timebase: 0.1, vdiv1: 2, vdiv2: 2 }),
      ],
      [
        ["gen1.out", "bb1.tp1", "red"], ["gen1.gnd", "bb1.tn1", "blue"], ...feed(5, 13), lead("bb1.a9", "bb1.a11", "orange"), ["bb1.a11", "bb1.a16", "orange", [0, -1]], ["bb1.a20", "bb1.tn20", "blue", [0, 0]],
        ["osc1.ch1", "bb1.b5", "yellow"], ["osc1.ch2", "bb1.b9", "green"], ["osc1.gnd", "bb1.tn28", "black"],
      ],
    ),
  },
  {
    id: "transistor", name: "Transistor switch",
    hint: "Hold the button: a tiny base current lets a large current flow through the LED. Select the transistor to compare.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard,
        named(plug("btn1", "button", "c", 3), "Push"), named(plug("r1", "resistor", "d", 9, { ohms: 10000 }), "Base"),
        plug("q1", "npn", "b", 12),
        named(plug("d1", "led", "d", 18), "Lamp"), named(plug("r2", "resistor", "c", 20, { ohms: 330 }), "Protect"),
      ],
      [
        ...RAILS, ...feed(3, 14), lead("bb1.a7", "bb1.a9", "green"),
        ["bb1.tp18", "bb1.a18", "red"], ["bb1.a24", "bb1.a12", "orange", [0, -3]],
      ],
    ),
  },
  {
    id: "nightlight", name: "Night light",
    hint: "Turn down the light on the sensor: in the dark its resistance rises and the transistor switches the LED on.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard,
        named(plug("d1", "led", "d", 2), "Lamp"), named(plug("r2", "resistor", "c", 4, { ohms: 330 }), "Protect"),
        plug("q1", "npn", "b", 8), named(plug("r1", "resistor", "d", 9, { ohms: 10000 }), "Pull-up"),
        named(plug("ldr1", "ldr", "c", 17, { light: 80 }), "Sensor"),
      ],
      [
        ...RAILS, ...feed(2, 10), ["bb1.tp13", "bb1.a13", "red"],
        lead("bb1.a9", "bb1.a17", "green"), ["bb1.a21", "bb1.tn21", "blue"],
      ],
    ),
  },
  {
    id: "flipflop", name: "Two transistor blinker",
    hint: "Each transistor switches the other one off for a while. Try 47 µF, or other base resistors.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard,
        named(plug("d1", "led", "d", 2), "Left"), named(plug("r1", "resistor", "c", 4, { ohms: 330 }), "R1"),
        plug("q1", "npn", "b", 8), named(plug("r3", "resistor", "d", 9, { ohms: 47000 }), "R3"),
        named(plug("d2", "led", "d", 14, { color: "green" }), "Right"), named(plug("r2", "resistor", "c", 16, { ohms: 330 }), "R2"),
        plug("q2", "npn", "b", 20), named(plug("r4", "resistor", "d", 21, { ohms: 56000 }), "R4"),
        named(plug("c2", "capacitor", "d", 5, { farads: 1e-5 }), "C2"),
        named(plug("c1", "capacitor", "c", 26, { farads: 1e-5 }), "C1"),
      ],
      [
        ...RAILS, ...feed(2, 10), ...feed(14, 22), ["bb1.tp13", "bb1.a13", "red"], ["bb1.tp25", "bb1.a25", "red"],
        ["bb1.a8", "bb1.a26", "orange", [0, -3]], ["bb1.a28", "bb1.a21", "yellow", [0, -1.5]],
        ["bb1.a20", "bb1.a5", "violet", [0, -3.5]], ["bb1.a7", "bb1.a9", "green", [0, -1]],
      ],
    ),
  },
  {
    id: "timer", name: "555 blinker",
    hint: "Turn Speed: the capacitor charges through Charge and Speed and discharges through Speed. The scope shows its voltage (CH1) and the output (CH2).",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard, chip("u1", "timer", 10),
        named(plug("r1", "resistor", "c", 2, { ohms: 10000 }), "Charge"), named(plug("p1", "pot", "d", 14, { ohms: 100000 }), "Speed"),
        named(plug("c1", "capacitor", "c", 20, { farads: 1e-5 }), "C"),
        named(plug("d1", "led", "d", 24), "Lamp"), named(plug("r3", "resistor", "c", 26, { ohms: 330 }), "Protect"),
        part("osc1", "scope", breadboard.x + 33, breadboard.y - 1, { timebase: 0.2, vdiv1: 2, vdiv2: 2 }),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp10", "bb1.a10", "red"], ["bb1.j10", "bb1.bn10", "blue"], ["bb1.j13", "bb1.bp13", "red"],
        ["bb1.tp2", "bb1.a2", "red"], ["bb1.a6", "bb1.a11", "orange"], ["bb1.b11", "bb1.a14", "orange", [0, -3]],
        ["bb1.a16", "bb1.a12", "violet", [0, -2]], ["bb1.b18", "bb1.b16", "violet", [0, -1]], ["bb1.b12", "bb1.a20", "violet", [0, -2.5]], ["bb1.a22", "bb1.tn22", "blue"],
        ["bb1.j11", "bb1.b12", "yellow", [-4.5, 0]], ["bb1.j12", "bb1.a24", "green"], ["bb1.a30", "bb1.tn30", "blue"],
        ["osc1.ch1", "bb1.e20", "yellow", [0, 3]], ["osc1.ch2", "bb1.e24", "green", [0, 2]], ["osc1.gnd", "bb1.tn27", "black"],
      ],
    ),
  },
  {
    id: "pitches", name: "555 with switched pitches",
    hint: "The DIP switch closes the four switches of the 74HC4066, each one adds its own resistor to the 555. One lever gives one tone, two give a higher one, none is silent. Click first, browsers stay silent until then.",
    board: pitchBoard(),
  },
  {
    id: "chaser", name: "Running light",
    hint: "Every clock moves the light on by one. The wire from Q5 to RST starts again after five.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard, chip("u1", "ring", 2),
        part("gen1", "generator", 2, 14, { wave: "square", hz: 4, amplitude: 2.5, offset: 2.5 }),
        ...[0, 1, 2, 3, 4].map((i) => plug(`d${i + 1}`, "led", "h", 11 + 3 * i, { color: ["red", "yellow", "green", "blue", "white"][i] })),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp2", "bb1.a2", "red"], ["bb1.j9", "bb1.bn9", "blue"], ["bb1.a5", "bb1.tn5", "blue"],
        ["gen1.out", "bb1.a4", "yellow"], ["gen1.gnd", "bb1.bn1", "black"],
        ["bb1.j2", "bb1.a3", "violet", [-2.5, 0]],
        ["bb1.j4", "bb1.i11", "orange", [0, 2]], ["bb1.j3", "bb1.i14", "orange", [0, 2.5]], ["bb1.j5", "bb1.i17", "orange", [0, 3]],
        ["bb1.j8", "bb1.i20", "orange", [0, 1.5]], ["bb1.a8", "bb1.a23", "orange", [0, -3]], ["bb1.b23", "bb1.i23", "orange", [2.5, 0]],
        ...[13, 16, 19, 22, 25].map((c): [string, string, string] => [`bb1.j${c}`, `bb1.bn${c}`, "blue"]),
      ],
    ),
  },
  {
    id: "shift", name: "Shift register by hand",
    hint: "Press Clock to move a 0 in, or Shift-click Data first to keep it down for a 1. Nothing lights up until Latch shows the bits on the LEDs. After eight clocks the bits go on into the second chip. Reset empties the shift registers, the next Latch switches the LEDs off. Select a chip to see its registers.",
    board: shiftByHand(),
  },
  {
    id: "shift-run", name: "Running pattern",
    hint: "The generator clocks two 74HC595 in a chain, an inverter feeds the last bit back the other way round: the LEDs fill up and empty again.",
    board: shiftRunning(),
  },
  {
    id: "digit", name: "Counting to 9",
    hint: "The counter drives the display. Hold Zero to start again, or set the generator to another frequency.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard, chip("u1", "counter", 2), chip("seg1", "display", 16),
        part("gen1", "generator", 2, 14, { wave: "square", hz: 2, amplitude: 2.5, offset: 2.5 }),
        named(plug("btn1", "button", "d", 22), "Zero"), named(plug("r1", "resistor", "c", 26, { ohms: 10000 }), "Pull-down"),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp2", "bb1.a2", "red"], ["bb1.j9", "bb1.bn9", "blue"], ["bb1.j4", "bb1.bp4", "red"],
        ["gen1.out", "bb1.j2", "yellow"], ["gen1.gnd", "bb1.bn1", "black"],
        ["bb1.a8", "bb1.a19", "orange", [0, -2]], ["bb1.a6", "bb1.a20", "orange", [0, -3]], ["bb1.a5", "bb1.j19", "orange"],
        ["bb1.a9", "bb1.j17", "orange"], ["bb1.a7", "bb1.j16", "orange"], ["bb1.j7", "bb1.a17", "green"], ["bb1.j8", "bb1.a16", "green"],
        ["bb1.a18", "bb1.tn18", "blue"],
        ["bb1.tp22", "bb1.a22", "red"], ["bb1.b26", "bb1.a3", "violet", [0, -4]], ["bb1.a30", "bb1.tn30", "blue"],
      ],
    ),
  },
  {
    id: "dip", name: "DIP switch",
    hint: "Every lever lights its own LED. Without a closed contact the 10 kΩ pull-down resistor holds the output at 0 V.",
    board: dipBoard(),
  },
  {
    id: "logic", name: "Logic gate",
    hint: "Shift-click keeps a button down, so A and B can be pressed together. Select the chip to make it AND, OR or XOR.",
    board: board(
      [
        named(fiveVolts, "Power"), breadboard, chip("u1", "gate", 12),
        named(plug("btn1", "button", "c", 2), "A"), named(plug("r1", "resistor", "d", 6, { ohms: 10000 }), "Pull A"),
        named(plug("btn2", "button", "c", 20), "B"), named(plug("r2", "resistor", "d", 24, { ohms: 10000 }), "Pull B"),
        named(plug("r3", "resistor", "h", 19, { ohms: 330 }), "Protect"), named(plug("d1", "led", "i", 23), "Out"),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp12", "bb1.a12", "red"], ["bb1.j18", "bb1.bn18", "blue"],
        ["bb1.tp2", "bb1.a2", "red"], ["bb1.a10", "bb1.tn10", "blue"], ["bb1.a6", "bb1.j12", "yellow"],
        ["bb1.tp20", "bb1.a20", "red"], ["bb1.a28", "bb1.tn28", "blue"], ["bb1.a24", "bb1.j13", "green"],
        ["bb1.j14", "bb1.j19", "orange"], ["bb1.j25", "bb1.bn25", "blue"],
      ],
    ),
  },
  {
    id: "amplifier", name: "Amplifier",
    hint: "The output is 1 + Feedback / Ground = 3.2 times the input. Change Feedback, or turn up the amplitude until the top is cut off.",
    board: board(
      [
        named({ ...supply, settings: { ...supply.settings } }, "Power"), breadboard, chip("u1", "opamp", 12),
        part("gen1", "generator", 2, 14, { wave: "sine", hz: 4, amplitude: 0.8, offset: 1 }),
        named(plug("r1", "resistor", "h", 5, { ohms: 10000 }), "Ground"), named(plug("r2", "resistor", "h", 19, { ohms: 22000 }), "Feedback"),
        part("osc1", "scope", breadboard.x + 33, breadboard.y - 1, { timebase: 0.1, vdiv1: 2, vdiv2: 2 }),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp13", "bb1.a13", "red"], ["bb1.j15", "bb1.bn15", "blue"],
        ["bb1.j5", "bb1.bn5", "blue"], ["bb1.j9", "bb1.j13", "violet"], ["bb1.i13", "bb1.j23", "violet", [0, 3]], ["bb1.a14", "bb1.j19", "green"],
        ["gen1.out", "bb1.j14", "yellow"], ["gen1.gnd", "bb1.bn1", "black"],
        ["osc1.ch1", "bb1.g14", "yellow", [0, 3]], ["osc1.ch2", "bb1.b14", "green", [0, -3]], ["osc1.gnd", "bb1.tn30", "black"],
      ],
    ),
  },
  {
    id: "bulb", name: "Light bulb",
    hint: "Close the switch: the cold filament takes a lot of current for an instant. Try 9 V and 12 V at the supply and mind the warning.",
    board: board(
      [
        named({ ...supply, settings: { ...supply.settings, volts: 6 } }, "Power"), breadboard,
        named(plug("s1", "switch", "c", 5), "Switch"), named(plug("la1", "lamp", "d", 9), "Lamp"),
      ],
      [...RAILS, ...feed(5, 13)],
    ),
  },
  {
    id: "motor", name: "Motor",
    hint: "Select the motor and move Load: it slows down and takes more current. Blocked it gets hot. Swap its wires to turn it backwards.",
    board: board(
      [
        named({ ...supply, settings: { ...supply.settings, volts: 6 } }, "Power"), breadboard,
        named(plug("s1", "switch", "c", 5, { closed: true }), "Switch"), part("m1", "motor", 46, 7),
      ],
      [...RAILS, ["bb1.tp5", "bb1.a5", "red"], ["bb1.a9", "m1.plus", "yellow"], ["m1.minus", "bb1.tn30", "black"]],
    ),
  },
  {
    id: "doorbell", name: "Doorbell",
    hint: "Hold the button, or Shift-click it. The box Sound switches the buzzer off.",
    board: board(
      [
        named({ ...supply, settings: { ...supply.settings, volts: 5 } }, "Power"), breadboard,
        named(plug("btn1", "button", "c", 5), "Bell"), named(plug("bz1", "buzzer", "d", 9), "Buzzer"),
      ],
      [...RAILS, ...feed(5, 11)],
    ),
  },
  {
    id: "tone", name: "Tones",
    hint: "A passive buzzer sounds with the frequency of the generator: turn its Freq. knob. Click somewhere first, browsers stay silent until then.",
    board: board(
      [
        part("gen1", "generator", 2, 3, { hz: 440 }), breadboard,
        named(plug("bz1", "buzzer", "d", 9, { sound: "passive" }), "Buzzer"),
      ],
      [["gen1.out", "bb1.a9", "yellow"], ["gen1.gnd", "bb1.tn1", "black"], ["bb1.a11", "bb1.tn11", "blue"]],
    ),
  },
  {
    id: "speaker", name: "Loudspeaker",
    hint: "Turn the volume potentiometer, the Freq. knob and the wave of the generator. A 10 µF capacitor from pin 1 to pin 8 amplifies ten times more, so the sine gets cut off. Click first, browsers stay silent until then.",
    board: board(
      [
        named({ ...supply, settings: { ...supply.settings } }, "Power"), breadboard, chip("u1", "amp", 12),
        part("gen1", "generator", 2, 14, { wave: "sine", hz: 440, amplitude: 0.2, offset: 0 }),
        named(plug("p1", "pot", "h", 5), "Volume"), named(plug("c1", "capacitor", "c", 15, { farads: 2.2e-4 }), "Coupling"),
        part("sp1", "speaker", breadboard.x + 23, breadboard.y - 8),
        part("osc1", "scope", breadboard.x + 33, breadboard.y - 1, { timebase: 0.001, vdiv1: 0.5, vdiv2: 2 }),
      ],
      [
        ...RAILS, ...BOTTOM_RAILS, ["bb1.tp14", "bb1.a14", "red"], ["bb1.j15", "bb1.bn15", "blue"], ["bb1.j13", "bb1.bn13", "blue"],
        ["gen1.out", "bb1.j9", "yellow"], ["gen1.gnd", "bb1.bn1", "black"],
        ["bb1.j5", "bb1.bn5", "blue"], ["bb1.j7", "bb1.j14", "orange"],
        ["bb1.a17", "sp1.plus", "violet"], ["sp1.minus", "bb1.tn30", "black"],
        ["osc1.ch1", "bb1.g14", "yellow", [0, 3]], ["osc1.ch2", "bb1.b17", "green", [0, -3]], ["osc1.gnd", "bb1.tn28", "black"],
      ],
    ),
  },
  {
    id: "burn", name: "Too much",
    hint: "47 Ω is far too little: switch the supply on and watch the LED, then pick a better value and press Replace.",
    board: light(47, false),
  },
];
