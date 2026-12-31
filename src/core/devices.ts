/** Parts that do something one can see or hear: lamp, buzzer and motor. */
import type { ModuleType } from "./module.ts";

/** Light bulbs by what they are made for. */
export const BULBS = {
  "3.5V": { name: "3.5 V, 0.2 A", volts: 3.5, amps: 0.2 },
  "6V": { name: "6 V, 0.1 A", volts: 6, amps: 0.1 },
  "12V": { name: "12 V, 0.1 A", volts: 12, amps: 0.1 },
};
export type Bulb = keyof typeof BULBS;
/** Seconds a filament takes to get hot, and how much of its resistance it has when cold. */
const WARMING = 0.05;
const COLD = 0.1;
/** A bulb stands this much more than it is made for. */
const BULB_MARGIN = 1.4;

/** The resistance of the filament grows with its temperature, 1 is the one it glows at normally. */
export const filamentOhms = (bulb: string, temperature: number): number => {
  const { volts, amps } = BULBS[bulb as Bulb];
  return (volts / amps) * (COLD + (1 - COLD) * temperature);
};

export const LAMP: ModuleType = {
  type: "lamp",
  pluggable: true,
  width: 4,
  height: 2,
  pins: [{ name: "a", x: 0, y: 1 }, { name: "b", x: 4, y: 1 }],
  settings: { bulb: "6V" },
  elements: ([a, b], s) => [{ kind: "resistor", a, b, ohms: filamentOhms(String(s.bulb), 0) }],
  live(element, memory, s) {
    if (element.kind === "resistor") element.ohms = filamentOhms(String(s.bulb), memory.temperature ?? 0);
  },
  advance({ volts, currents }, s, memory, seconds) {
    const { volts: rated, amps } = BULBS[s.bulb as Bulb];
    const share = Math.abs((volts[0] - volts[1]) * currents[0]) / (rated * amps);
    memory.temperature = (memory.temperature ?? 0) + (share - (memory.temperature ?? 0)) * Math.min(1, seconds / WARMING);
  },
  report: (memory) => ({ glow: memory.temperature ?? 0 }),
  loads: ({ volts, currents }, s) => {
    const { volts: rated, amps } = BULBS[s.bulb as Bulb];
    return [{ what: "power", ratio: Math.abs((volts[0] - volts[1]) * currents[0]) / (rated * amps * BULB_MARGIN) }];
  },
};

export const SOUNDS = ["active", "passive"];
export const BUZZER = { ohms: 170, tone: 2300, from: 1.5, full: 5, maxVolts: 9, reverseVolts: 6, silent: 10 };

/** An active buzzer has its own tone, a passive one sounds with the frequency of the signal it gets. */
export const BUZZER_TYPE: ModuleType = {
  type: "buzzer",
  pluggable: true,
  width: 2,
  height: 2,
  pins: [{ name: "plus", x: 0, y: 1 }, { name: "minus", x: 2, y: 1 }],
  settings: { sound: "active", paint: "black" },
  elements: ([a, b]) => [{ kind: "resistor", a, b, ohms: BUZZER.ohms }],
  advance({ volts }, s, memory, seconds) {
    const volt = volts[0] - volts[1];
    let loud: number;
    if (s.sound === "active") {
      loud = volt > BUZZER.from ? Math.min(1, (volt - BUZZER.from) / (BUZZER.full - BUZZER.from)) : 0;
    } else {
      // only what changes makes a sound, so the mean is taken away
      memory.mean = (memory.mean ?? 0) + (volt - (memory.mean ?? 0)) * Math.min(1, seconds / 0.2);
      const swing = volt - memory.mean;
      memory.since = (memory.since ?? 0) + seconds;
      if (swing > 0.3 && !memory.high) {
        if (memory.edges) memory.hz = 1 / memory.since;
        memory.edges = 1;
        memory.since = 0;
        memory.high = 1;
      } else if (swing < -0.3) memory.high = 0;
      if (memory.since > 1 / BUZZER.silent) memory.hz = memory.edges = 0;
      loud = memory.hz ? Math.min(1, (2 * Math.abs(swing)) / BUZZER.full) : 0;
    }
    memory.sum = (memory.sum ?? 0) + loud * seconds;
    memory.time = (memory.time ?? 0) + seconds;
  },
  report(memory, s) {
    if (memory.time) memory.level = memory.sum / memory.time;
    memory.sum = memory.time = 0;
    return { sound: { hz: s.sound === "active" ? BUZZER.tone : memory.hz ?? 0, level: memory.level ?? 0 } };
  },
  loads: ({ volts }, s) => {
    const volt = volts[0] - volts[1];
    return s.sound === "active"
      ? [{ what: "voltage", ratio: volt / BUZZER.maxVolts }, { what: "reverse voltage", ratio: -volt / BUZZER.reverseVolts }]
      : [{ what: "voltage", ratio: Math.abs(volt) / BUZZER.maxVolts }];
  },
};

/**
 * A small direct current motor. It is a resistance and, while it turns, a source that works against the
 * voltage outside. A speed of 1 is about what it reaches at its 6 V without load.
 */
export const MOTOR = {
  volts: 6, ohms: 20, friction: 0.02, brake: 0.4, inertia: 0.09, watts: 1.5, amps: 0.5, turns: 1.5,
  /** The hum it makes hardly turning, and how much higher it gets by a speed of 1. */
  hum: 70, rise: 110,
};

/** The colours a motor can be had in; grey is the bare metal. */
export const PAINTS = ["grey", "red", "orange", "yellow", "green", "blue", "black"];

export const MOTOR_TYPE: ModuleType = {
  type: "motor",
  width: 6,
  height: 4,
  pins: [{ name: "plus", x: 0, y: 1 }, { name: "minus", x: 0, y: 3 }],
  settings: { load: 0, paint: "grey", swapped: false, size: 1 },
  elements: ([plus, minus]) => [{ kind: "source", plus, minus, volts: 0, ohms: MOTOR.ohms }],
  live(element, memory) {
    if (element.kind === "source") element.volts = (memory.speed ?? 0) * MOTOR.volts;
  },
  advance({ currents }, s, memory, seconds) {
    // what flows into the motor turns it
    const amps = -currents[0];
    const speed = memory.speed ?? 0;
    const brake = MOTOR.friction + (Number(s.load) / 100) * MOTOR.brake;
    let next = 0;
    if (speed || Math.abs(amps) > brake) {
      next = speed + ((amps - brake * Math.sign(speed || amps)) / MOTOR.inertia) * seconds;
      // friction stops a motor, it does not turn it back
      if (speed && Math.sign(next) !== Math.sign(speed) && Math.abs(amps) <= brake) next = 0;
    }
    memory.speed = next;
    memory.angle = ((memory.angle ?? 0) + next * MOTOR.turns * 360 * seconds) % 360;
  },
  report: (memory) => {
    // the faster it turns, the higher and louder it sounds
    const pace = Math.abs(memory.speed ?? 0);
    return {
      speed: memory.speed ?? 0,
      angle: memory.angle ?? 0,
      sound: { voice: "motor", hz: MOTOR.hum + pace * MOTOR.rise, level: pace < 0.03 ? 0 : Math.min(0.75, 0.12 + 0.4 * pace) },
    };
  },
  loads: ({ volts, currents }) => {
    const amps = Math.abs(currents[0]);
    // what is not turned into movement becomes heat in the winding
    return [
      { what: "power", ratio: (amps * amps * MOTOR.ohms) / MOTOR.watts },
      { what: "current", ratio: amps / MOTOR.amps },
      { what: "voltage", ratio: Math.abs(volts[0] - volts[1]) / (2.5 * MOTOR.volts) },
    ];
  },
};

export const DEVICES = [LAMP, BUZZER_TYPE, MOTOR_TYPE];
