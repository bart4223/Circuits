import type { Circuit } from "./netlist.ts";
import { Simulation, type State } from "./simulation.ts";

export type Request =
  | { type: "ping" }
  /** `fresh` forgets heat and damage, for New, Undo and Redo. */
  | { type: "load"; circuit: Circuit; fresh?: boolean }
  | { type: "set"; id: string; key: string; value: number | boolean | string }
  | { type: "replace"; id: string }
  /** `speed` below 1 is slow motion: less time passes in the circuit than outside, in finer steps. */
  | { type: "tick"; milliseconds: number; speed?: number };

export type Response =
  | { type: "pong" }
  | { type: "state"; state: State }
  | { type: "none" };

/** Length of one time step of the simulation, in milliseconds. */
export const STEP = 0.1;
/** A tick never catches up more than this, so a sleeping tab does not freeze when it wakes. */
const MAX_TICK = 100;
/** Time steps for one period of the fastest generator. */
const PER_PERIOD = 40;
/** More steps than this in one tick take too long, then the time in the circuit runs slower. */
export const MAX_STEPS = 2500;

/** What the worker does. Kept here so that it can be tested and can run without a worker. */
export function createHost(): (request: Request) => Response {
  let simulation: Simulation | undefined;
  let pending = 0;
  let rate: number | undefined;

  return (request) => {
    if (request.type === "ping") return { type: "pong" };
    if (request.type === "load") simulation = new Simulation(request.circuit, request.fresh ? undefined : simulation);
    if (!simulation) return { type: "none" };
    if (request.type === "set") simulation.set(request.id, request.key, request.value);
    if (request.type === "replace") simulation.replace(request.id);
    if (request.type === "tick") {
      const speed = request.speed ?? 1;
      const outside = Math.min(request.milliseconds, MAX_TICK) / 1000;
      const frequency = simulation.frequency();
      const step = Math.min((STEP / 1000) * speed, frequency ? 1 / (frequency * PER_PERIOD) : Infinity);
      // what does not fill a whole step is kept for the next tick
      pending += outside * speed;
      let steps = Math.floor(pending / step + 1e-6);
      pending -= steps * step;
      if (steps > MAX_STEPS) {
        steps = MAX_STEPS;
        pending = 0;
      }
      for (let i = 0; i < steps; i++) simulation.step(step);
      rate = steps === MAX_STEPS && outside ? (steps * step) / outside : speed;
    }
    return { type: "state", state: { ...simulation.state(), rate } };
  };
}
