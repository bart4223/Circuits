/**
 * Integrated circuits as behaviour models: they read the voltages at their pins and drive their outputs.
 * Digital outputs follow one time step later; the op-amp is part of the system of equations.
 */
import { DIODE, LED_MODELS, ledColor } from "./led.ts";
import type { Load, Memory, ModuleType, Pin, Reading } from "./module.ts";

export interface ChipPin {
  name: string;
  /** As printed on the chip. */
  print: string;
  help: string;
}

/** Pins in the order of their numbers: from the bottom left, counterclockwise, as on a real DIP. */
const dip = (pins: ChipPin[]): { width: number; height: number; pins: Pin[] } => {
  const half = pins.length / 2;
  return {
    width: half - 1,
    height: 3,
    pins: pins.map(({ name }, i) => ({ name, x: i < half ? i : pins.length - 1 - i, y: i < half ? 3 : 0 })),
  };
};

const pinout = (text: string): ChipPin[] =>
  text.trim().split("\n").map((line) => {
    const [name, print, ...help] = line.trim().split(/\s+/);
    return { name, print, help: help.join(" ") };
  });

/** Below this a chip does not work, its outputs are open. */
const MIN_SUPPLY = 2;

/** The supply pins of a chip, the voltage between them and what it may be. */
const supplyLoads = (volts: number, max: number): Load[] => [
  { what: "voltage", ratio: volts / max },
  { what: "reverse voltage", ratio: -volts / 0.7 },
];

/** High or low with a gap in between, in which an input stays what it was. */
function read(memory: Memory, key: string, volts: number, supply: number): number {
  const level = volts > 0.7 * supply ? 1 : volts < 0.3 * supply ? 0 : (memory[key] ?? (volts > supply / 2 ? 1 : 0));
  memory[key] = level;
  return level;
}

/** A logic chip: inputs and outputs by their position in the pins, `outputs` computes from the inputs. */
function logic(
  gnd: number, vcc: number, inputs: number[], outputs: number[],
  compute: (read: number[], memory: Memory, settings: Record<string, unknown>, count: boolean) => number[],
  { ohms, maxVolts, maxAmps }: { ohms: number; maxVolts: number; maxAmps: number },
): Pick<ModuleType, "elements" | "react" | "loads"> {
  return {
    // the outputs, then the little the chip takes from its supply for itself
    elements: (nets) => [
      ...outputs.map((o) => ({ kind: "drive" as const, pin: nets[o], high: nets[vcc], low: nets[gnd], ohms, level: -1 })),
      { kind: "resistor" as const, a: nets[vcc], b: nets[gnd], ohms: 100000 },
    ],
    react(volts, memory, settings, count) {
      const supply = volts[vcc] - volts[gnd];
      if (supply < MIN_SUPPLY) {
        for (const key of Object.keys(memory)) delete memory[key];
        return outputs.map(() => -1);
      }
      return compute(inputs.map((i) => read(memory, `in${i}`, volts[i] - volts[gnd], supply)), memory, settings, count);
    },
    loads: ({ volts, currents }) => [
      ...supplyLoads(volts[vcc] - volts[gnd], maxVolts),
      { what: "current", ratio: Math.max(...currents.map(Math.abs)) / maxAmps },
    ],
  };
}

const HC = { ohms: 50, maxVolts: 7, maxAmps: 0.025 };
const CD = { ohms: 300, maxVolts: 18, maxAmps: 0.025 };

export interface Chip extends ModuleType {
  chip: { title: string; help: string; pins: ChipPin[] };
}

const chip = (type: string, title: string, help: string, pins: ChipPin[], rest: Omit<ModuleType, "type" | "width" | "height" | "pins" | "pluggable" | "settings"> & { settings?: ModuleType["settings"] }): Chip =>
  ({
    type, ...dip(pins), pluggable: true, ...rest, chip: { title, help, pins },
    // the package can be painted, grey is the usual one; the display chooses the colour of its light instead
    settings: { ...(type !== "display" && { paint: "grey" }), ...rest.settings },
  });

const TIMER_PINS = pinout(`
  gnd GND 0 V
  trg TRIG Below half of CTRL the output goes high
  out OUT Output
  rst RST Low switches the output off, open means high
  ctl CTRL Two thirds of the supply, usually left open
  thr THR Above CTRL the output goes low
  dis DIS Connected to 0 V while the output is low
  vcc VCC Supply, 2 to 16 V`);

export const TIMER = chip("timer", "555", "Timer. With two resistors and a capacitor it blinks: the capacitor charges to two thirds of the supply and discharges to one third.", TIMER_PINS, {
  // gnd trg out rst ctl thr dis vcc
  elements: ([gnd, , out, rst, ctl, , dis, vcc]) => [
    { kind: "resistor", a: vcc, b: ctl, ohms: 5000 },
    { kind: "resistor", a: ctl, b: gnd, ohms: 10000 },
    { kind: "resistor", a: vcc, b: rst, ohms: 100000 },
    { kind: "drive", pin: out, high: vcc, low: gnd, ohms: 15, level: -1 },
    { kind: "drive", pin: dis, high: dis, low: gnd, ohms: 10, level: -1 },
  ],
  react([gnd, trg, , rst, ctl, thr, , vcc], memory) {
    if (vcc - gnd < MIN_SUPPLY) {
      delete memory.q;
      return [-1, -1];
    }
    if (rst - gnd < 0.7) memory.q = 0;
    else if (trg < gnd + (ctl - gnd) / 2) memory.q = 1;
    else if (thr > ctl) memory.q = 0;
    const q = memory.q ?? 0;
    return [q, q ? -1 : 0];
  },
  loads: ({ volts, currents }) => [
    ...supplyLoads(volts[7] - volts[0], 16),
    { what: "current", ratio: Math.max(Math.abs(currents[3]), Math.abs(currents[4])) / 0.2 },
  ],
});

export const GATE_KINDS: Record<string, { name: string; compute: (a: number, b: number) => number }> = {
  "00": { name: "NAND", compute: (a, b) => 1 - (a & b) },
  "08": { name: "AND", compute: (a, b) => a & b },
  "32": { name: "OR", compute: (a, b) => a | b },
  "86": { name: "XOR", compute: (a, b) => a ^ b },
};

const GATE_PINS = pinout(`
  a1 1A Input of gate 1
  b1 1B Input of gate 1
  y1 1Y Output of gate 1
  a2 2A Input of gate 2
  b2 2B Input of gate 2
  y2 2Y Output of gate 2
  gnd GND 0 V
  y3 3Y Output of gate 3
  a3 3A Input of gate 3
  b3 3B Input of gate 3
  y4 4Y Output of gate 4
  a4 4A Input of gate 4
  b4 4B Input of gate 4
  vcc VCC Supply, 2 to 6 V`);

export const GATE = chip("gate", "74HC", "Four gates with two inputs each. An open input reads low here; on a real chip it would be undefined.", GATE_PINS, {
  settings: { kind: "00" },
  ...logic(6, 13, [0, 1, 3, 4, 8, 9, 11, 12], [2, 5, 7, 10], (i, _memory, settings) => {
    const { compute } = GATE_KINDS[String(settings.kind)];
    return [0, 2, 4, 6].map((n) => compute(i[n], i[n + 1]));
  }, HC),
});

const INVERTER_PINS = pinout(`
  a1 1A Input 1
  y1 1Y Output 1
  a2 2A Input 2
  y2 2Y Output 2
  a3 3A Input 3
  y3 3Y Output 3
  gnd GND 0 V
  y4 4Y Output 4
  a4 4A Input 4
  y5 5Y Output 5
  a5 5A Input 5
  y6 6Y Output 6
  a6 6A Input 6
  vcc VCC Supply, 2 to 6 V`);

export const INVERTER = chip("inverter", "74HC04", "Six inverters: every output is the opposite of its input.", INVERTER_PINS, {
  ...logic(6, 13, [0, 2, 4, 8, 10, 12], [1, 3, 5, 7, 9, 11], (i) => i.map((level) => 1 - level), HC),
});

const OPAMP_PINS = pinout(`
  of1 OS1 Offset, not used here
  inm IN- Inverting input
  inp IN+ Non-inverting input
  vm V- Negative supply or 0 V
  of2 OS2 Offset, not used here
  out OUT Output
  vp V+ Positive supply
  nc NC Not connected`);

export const OPAMP = chip("opamp", "OP", "Operational amplifier: it amplifies the difference between IN+ and IN- 100,000 times, so feedback decides what it does. The output reaches from V- to about 1.2 V below V+.", OPAMP_PINS, {
  // of1 inm inp vm of2 out vp nc
  elements: ([, inm, inp, vm, , out, vp]) => [
    { kind: "opamp", plus: inp, minus: inm, out, vneg: vm, vpos: vp, ohms: 75 },
    { kind: "resistor", a: vp, b: vm, ohms: 6800 },
  ],
  loads: ({ volts, currents }) => [...supplyLoads(volts[6] - volts[3], 32), { what: "current", ratio: Math.abs(currents[0]) / 0.06 }],
});

const AMP_PINS = pinout(`
  g1 GAIN Gain, a capacitor to pin 8 makes it 200
  inm IN- Inverting input, usually to 0 V
  inp IN+ Input, the signal
  gnd GND 0 V
  out OUT Output, rests at half the supply: speaker behind a capacitor
  vs VS Supply, 4 to 12 V
  byp BYP Bypass, usually left open
  g8 GAIN Gain, see pin 1`);

/**
 * The gain of the LM386 is set between pins 1 and 8. A current after the input flows there through what
 * the chip has inside, and what is connected outside lies parallel: with 1.35 kΩ inside the gain is 20,
 * a capacitor shorts it for the signal and the gain is 200.
 */
export const AMP = chip("amp", "LM386", "Audio amplifier: it drives a speaker. The gain is 20, with 10 µF between pins 1 and 8 it is 200.", AMP_PINS, {
  // g1 inm inp gnd out vs byp g8
  elements: ([g1, inm, inp, gnd, out, vs, byp, g8]) => [
    { kind: "source", plus: out, minus: gnd, volts: 0, ohms: 1 },
    // what the output gives comes from the supply
    { kind: "current", from: vs, to: gnd, amps: 0 },
    { kind: "current", from: g1, to: g8, amps: 0 },
    // 1.35 kΩ inside, parallel to the 150 Ω that stand for the current source following the pins
    { kind: "resistor", a: g1, b: g8, ohms: 135 },
    { kind: "resistor", a: vs, b: gnd, ohms: 2200 },
    { kind: "resistor", a: inp, b: gnd, ohms: 50000 },
    { kind: "resistor", a: inm, b: gnd, ohms: 50000 },
    { kind: "resistor", a: g1, b: gnd, ohms: 1e6 },
    { kind: "resistor", a: g8, b: gnd, ohms: 1e6 },
    { kind: "resistor", a: byp, b: gnd, ohms: 1e6 },
  ],
  live(_, memory, _settings, [output, draw, gain]) {
    if (output.kind === "source") output.volts = memory.out ?? 0;
    if (draw.kind === "current") draw.amps = memory.draw ?? 0;
    if (gain.kind === "current") gain.amps = (memory.in ?? 0) / 150;
  },
  advance({ volts, currents }, _, memory) {
    const supply = volts[5] - volts[3];
    if (supply < 4) {
      memory.out = memory.in = memory.draw = 0;
      return;
    }
    const amplified = 200 * ((memory.in ?? 0) - (volts[7] - volts[0]));
    memory.out = Math.min(supply - 1, Math.max(0.5, supply / 2 + amplified));
    memory.in = volts[2] - volts[1];
    memory.draw = Math.max(0, currents[0]);
  },
  loads: ({ volts, currents }) => [...supplyLoads(volts[5] - volts[3], 15), { what: "current", ratio: Math.abs(currents[0]) / 1 }],
});

/** Counts the rising edges of the clock while inhibit is low. */
function count(memory: Memory, clock: number, inhibit: number, reset: number, counting: boolean): number {
  const tick = clock && !inhibit ? 1 : 0;
  if (reset) memory.n = 0;
  else if (tick && memory.tick === 0 && counting) memory.n = ((memory.n ?? 0) + 1) % 10;
  memory.tick = tick;
  return memory.n ?? 0;
}

const RING_PINS = pinout(`
  q5 Q5 High at count 5
  q1 Q1 High at count 1
  q0 Q0 High at count 0
  q2 Q2 High at count 2
  q6 Q6 High at count 6
  q7 Q7 High at count 7
  q3 Q3 High at count 3
  vss VSS 0 V
  q8 Q8 High at count 8
  q4 Q4 High at count 4
  q9 Q9 High at count 9
  co CO High from 0 to 4, to clock a next chip
  inh INH High stops counting
  clk CLK Counts when it rises
  rst RST High goes back to 0
  vdd VDD Supply, 3 to 18 V`);

export const RING = chip("ring", "4017", "Decade counter: one of ten outputs is high, each clock moves on to the next. Good for running lights.", RING_PINS, {
  ...logic(7, 15, [13, 12, 14], [2, 1, 3, 6, 9, 0, 4, 5, 8, 10, 11], ([clk, inh, rst], memory, _settings, counting) => {
    const n = count(memory, clk, inh, rst, counting);
    return [...Array.from({ length: 10 }, (_, i) => (i === n ? 1 : 0)), n < 5 ? 1 : 0];
  }, CD),
});

/** Which of the segments a to g make each digit. */
export const DIGITS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];

const COUNTER_PINS = pinout(`
  clk CLK Counts when it rises
  inh INH High stops counting
  dei DEI High shows the digit
  deo DEO Follows DEI
  co CO High from 0 to 4, to clock a next chip
  f f Segment f
  g g Segment g
  vss VSS 0 V
  d d Segment d
  a a Segment a
  e e Segment e
  b b Segment b
  c c Segment c
  ucs UCS Segment c even while the display is off
  rst RST High goes back to 0
  vdd VDD Supply, 3 to 18 V`);

export const COUNTER = chip("counter", "4026", "Counts from 0 to 9 and drives a 7-segment display directly. DEI has to be high to see the digit.", COUNTER_PINS, {
  // outputs: a to g, then co, deo, ucs
  ...logic(7, 15, [0, 1, 2, 14], [9, 11, 12, 8, 10, 5, 6, 4, 3, 13], ([clk, inh, dei, rst], memory, _settings, counting) => {
    const n = count(memory, clk, inh, rst, counting);
    const segments = [..."abcdefg"].map((s) => (dei && DIGITS[n].includes(s) ? 1 : 0));
    return [...segments, n < 5 ? 1 : 0, dei, n === 2 ? 0 : 1];
  }, CD),
});

const DISPLAY_PINS = pinout(`
  e e Segment e
  d d Segment d
  k1 K Common cathode
  c c Segment c
  dp dp Decimal point
  b b Segment b
  a a Segment a
  k2 K Common cathode
  f f Segment f
  g g Segment g`);

/** The diodes of the display in the order of its elements. */
export const SEGMENTS = ["a", "b", "c", "d", "e", "f", "g", "dp"];

export const DISPLAY = chip("display", "7 segments", "Eight LEDs with a common cathode (K). Like every LED they need their current limited.", DISPLAY_PINS, {
  strips: [["k1", "k2"]],
  settings: { color: "red" },
  elements: (nets, settings) => SEGMENTS.map((s) => ({
    kind: "diode", anode: nets[DISPLAY_PINS.findIndex((p) => p.name === s)], cathode: nets[2], model: LED_MODELS[ledColor(settings.color)],
  })),
  loads: ({ volts, currents }: Reading, settings) => [
    { what: "current", ratio: Math.max(...currents) / LED_MODELS[ledColor(settings.color)].maxCurrent },
    { what: "reverse voltage", ratio: Math.max(...SEGMENTS.map((s) => volts[2] - volts[DISPLAY_PINS.findIndex((p) => p.name === s)])) / 5 },
  ],
});

const ANALOG_PINS = pinout(`
  y1 1Y Switch 1, one side
  z1 1Z Switch 1, other side
  z2 2Z Switch 2, one side
  y2 2Y Switch 2, other side
  e2 2E High closes switch 2
  e3 3E High closes switch 3
  gnd GND 0 V
  y3 3Y Switch 3, one side
  z3 3Z Switch 3, other side
  z4 4Z Switch 4, one side
  y4 4Y Switch 4, other side
  e4 4E High closes switch 4
  e1 1E High closes switch 1
  vcc VCC Supply, 2 to 10 V`);

/** The two sides of each switch and its control input, as positions in the pins. */
const ANALOG_SWITCHES = [[0, 1, 12], [3, 2, 4], [7, 8, 5], [10, 9, 11]];
/** What is left of a switch that is open. */
const OPEN_SWITCH = 1e9;
/** The resistance of a closed switch falls with the supply: about 240 Ω at 2 V, 50 Ω at 4.5 V, 22 Ω at 9 V. */
export const onOhms = (supply: number) => 170 / (supply - 1.3);

export const ANALOG = chip("analog", "74HC4066", "Four switches for signals: each one is closed by its own control input and passes in both directions. Signals have to stay between GND and VCC.", ANALOG_PINS, {
  // the four switches, then the clamp diodes from both sides of each to the supply pins, the inputs and the supply
  elements: (nets) => {
    const [gnd, vcc] = [nets[6], nets[13]];
    return [
      ...ANALOG_SWITCHES.map(([y, z]) => ({ kind: "resistor" as const, a: nets[y], b: nets[z], ohms: OPEN_SWITCH })),
      ...ANALOG_SWITCHES.flatMap(([y, z]) => [y, z].flatMap((pin) => [
        { kind: "diode" as const, anode: nets[pin], cathode: vcc, model: DIODE },
        { kind: "diode" as const, anode: gnd, cathode: nets[pin], model: DIODE },
      ])),
      ...ANALOG_SWITCHES.map(([, , e]) => ({ kind: "resistor" as const, a: nets[e], b: gnd, ohms: 1e7 })),
      { kind: "resistor" as const, a: vcc, b: gnd, ohms: 100000 },
    ];
  },
  advance({ volts }, _, memory) {
    const supply = volts[13] - volts[6];
    memory.ohms = supply < MIN_SUPPLY ? 0 : onOhms(supply);
    ANALOG_SWITCHES.forEach(([, , e], i) => (memory[`on${i}`] = memory.ohms ? read(memory, `in${i}`, volts[e] - volts[6], supply) : 0));
  },
  live(_, memory, _settings, all) {
    ANALOG_SWITCHES.forEach((_, i) => {
      const element = all[i];
      if (element.kind === "resistor") element.ohms = memory[`on${i}`] ? memory.ohms : OPEN_SWITCH;
    });
  },
  // 25 mA through a switch, and 20 mA through a clamp diode, which only conducts beyond the supply
  loads: ({ volts, currents }) => [
    ...supplyLoads(volts[13] - volts[6], 10),
    { what: "current", ratio: Math.max(...currents.slice(0, 4).map(Math.abs)) / 0.025 },
    { what: "current", ratio: Math.max(...currents.slice(4, 20).map(Math.abs)) / 0.02 },
  ],
});

const SHIFT_PINS = pinout(`
  qb QB Output B
  qc QC Output C
  qd QD Output D
  qe QE Output E
  qf QF Output F
  qg QG Output G
  qh QH Output H
  gnd GND 0 V
  qh2 QH' The last bit of the shift register, to SER of a next chip
  srclr SRCLR Low empties the shift register, open means high
  srclk SRCLK The bits move on when it rises
  rclk RCLK The outputs take the bits when it rises
  oe OE High switches the outputs QA to QH off
  ser SER The bit that comes in next
  qa QA Output A
  vcc VCC Supply, 2 to 6 V`);

/** QA to QH, then QH', as positions in the pins. */
const SHIFT_OUTPUTS = [14, 0, 1, 2, 3, 4, 5, 6, 8];
/** The eight bits of a register from A to H. */
const bits = (value: number) => Array.from({ length: 8 }, (_, i) => (value >> i) & 1).join("");

export const SHIFT = chip("shift", "74HC595", "Shift register: SRCLK pushes the bit at SER in at A and all others one further, RCLK copies them to the outputs. At most 35 mA per output and 70 mA for the whole chip.", SHIFT_PINS, {
  elements: (nets) => {
    const [gnd, vcc] = [nets[7], nets[15]];
    return [
      ...SHIFT_OUTPUTS.map((o) => ({ kind: "drive" as const, pin: nets[o], high: vcc, low: gnd, ohms: 50, level: -1 })),
      { kind: "resistor" as const, a: vcc, b: gnd, ohms: 100000 },
      { kind: "resistor" as const, a: vcc, b: nets[9], ohms: 100000 },
    ];
  },
  react(volts, memory, _settings, counting) {
    const supply = volts[15] - volts[7];
    if (supply < MIN_SUPPLY) {
      for (const key of Object.keys(memory)) delete memory[key];
      return SHIFT_OUTPUTS.map(() => -1);
    }
    const [ser, srclk, rclk, srclr, oe] = [13, 10, 11, 9, 12].map((i) => read(memory, `in${i}`, volts[i] - volts[7], supply));
    let shift = memory.shift ?? 0;
    // the outputs first: with both clocks tied together they are one step behind, as on the real chip
    if (rclk && memory.rclk === 0 && counting) memory.latch = shift;
    if (!srclr) shift = 0;
    else if (srclk && memory.srclk === 0 && counting) shift = ((shift << 1) | ser) & 255;
    memory.shift = shift;
    memory.srclk = srclk;
    memory.rclk = rclk;
    const latch = memory.latch ?? 0;
    return [...Array.from({ length: 8 }, (_, i) => (oe ? -1 : (latch >> i) & 1)), shift >> 7];
  },
  report: (memory) => ({ rows: [["Shift A→H", bits(memory.shift ?? 0)], ["Output A→H", bits(memory.latch ?? 0)]] }),
  loads: ({ volts, currents }) => {
    const outputs = currents.slice(0, 9).map(Math.abs);
    return [
      ...supplyLoads(volts[15] - volts[7], 7),
      { what: "current", ratio: Math.max(...outputs) / 0.035 },
      { what: "current", ratio: outputs.reduce((a, b) => a + b, 0) / 0.07 },
    ];
  },
});

export const CHIPS = [TIMER, GATE, INVERTER, OPAMP, AMP, RING, COUNTER, DISPLAY, ANALOG, SHIFT];
