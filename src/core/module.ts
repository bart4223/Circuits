import type { Element, Solution } from "./solver.ts";

/** A connection point, placed in grid units from the top left corner of its module. */
export interface Pin {
  name: string;
  x: number;
  y: number;
}

export type Settings = Record<string, number | boolean | string>;

/** One limit of a module and how much of it is in use: 1 is exactly the rating. */
export interface Load {
  what: "power" | "current" | "voltage" | "reverse voltage";
  ratio: number;
}

/** What a module sees of the solution: the voltages at its pins and the currents of its own elements. */
export interface Reading {
  volts: number[];
  currents: number[];
}

/** What a module shows of itself besides voltages and currents. */
export interface Outward {
  /** Further lines for the inspector, like the bits in a register. */
  rows?: [string, string][];
  /** How hot the filament of a lamp is, 1 is its normal light. */
  glow?: number;
  /** `wave` has the shape of a speaker's signal: the cosine and then the sine parts of its harmonics. */
  sound?: { voice?: "motor" | "wave"; hz: number; level: number; wave?: number[] };
  /** Of a motor: 1 is about its speed at 6 V, negative backwards; the angle of its shaft in degrees. */
  speed?: number;
  angle?: number;
}

/** What a module remembers between two time steps. */
export type Memory = Record<string, number>;

export interface ModuleType {
  type: string;
  /** Size on the board in grid units. */
  width: number;
  height: number;
  pins: Pin[];
  /** Where the pins are with other settings, in the order of `pins`, for more than two sockets that can trade places. */
  arrange?(settings: Settings): { x: number; y: number }[];
  settings: Settings;
  /** Pins that are connected inside the module, like the rows of a breadboard. */
  strips?: string[][];
  /** Parts with legs that fit into the holes of a breadboard. */
  pluggable?: boolean;
  /** Instruments stand upright and cannot be turned. */
  upright?: boolean;
  /** Its pins are holes that parts can be plugged into. */
  holes?: boolean;
  /** The electrical primitives. `nets` has the net of every pin, in the order of `pins`. */
  elements(nets: number[], settings: Settings): Element[];
  /** A row of separate switches in one package, contact i between the pins i and i + contacts. */
  contacts?: number;
  /**
   * So many LEDs in one package, LED i between the pins i and i + segments, its element i. Each one
   * heats up and burns out on its own: `loads` is asked about one of them at a time.
   */
  segments?: number;
  /** An integrated circuit, with what is printed on it and the help for its pins. */
  chip?: { title: string; help: string; pins: { name: string; print: string; help: string }[] };
  /**
   * The levels of its drive elements (1 high, 0 low, -1 open) for the voltages at its pins.
   * `count` is false while nothing has happened yet that a counter should count.
   */
  react?(volts: number[], memory: Memory, settings: Settings, count: boolean): number[];
  /** The voltage of its first element, a source, at a moment. */
  drive?(settings: Settings, seconds: number): number;
  /** Sets its elements, above all the first, from what the module remembers, before the circuit is solved. */
  live?(element: Element, memory: Memory, settings: Settings, all: Element[]): void;
  /** Takes what has happened in a time step into the memory. */
  advance?(reading: Reading, settings: Settings, memory: Memory, seconds: number): void;
  /** What there is to see or hear, asked once for every picture. */
  report?(memory: Memory, settings: Settings): Outward;
  /** How close the module is to its limits. Without this function nothing can break it. */
  loads?(reading: Reading, settings: Settings): Load[];
}

export function readingOf(nets: number[], first: number, count: number, solution: Solution): Reading {
  return {
    volts: nets.map((net) => solution.volts[net]),
    currents: Array.from(solution.currents.subarray(first, first + count)),
  };
}
