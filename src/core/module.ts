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

export interface ModuleType {
  type: string;
  /** Size on the board in grid units. */
  width: number;
  height: number;
  pins: Pin[];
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
  /** The voltage of its first element, a source, at a moment. */
  drive?(settings: Settings, seconds: number): number;
  /** How close the module is to its limits. Without this function nothing can break it. */
  loads?(reading: Reading, settings: Settings): Load[];
}

export function readingOf(nets: number[], first: number, count: number, solution: Solution): Reading {
  return {
    volts: nets.map((net) => solution.volts[net]),
    currents: Array.from(solution.currents.subarray(first, first + count)),
  };
}
