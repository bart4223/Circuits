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

/** What the worker does. Kept here so that it can be tested and can run without a worker. */
export function createHost(): (request: Request) => Response {
  let simulation: Simulation | undefined;
  let pending = 0;

  return (request) => {
    if (request.type === "ping") return { type: "pong" };
    if (request.type === "load") simulation = new Simulation(request.circuit, request.fresh ? undefined : simulation);
    if (!simulation) return { type: "none" };
    if (request.type === "set") simulation.set(request.id, request.key, request.value);
    if (request.type === "replace") simulation.replace(request.id);
    if (request.type === "tick") {
      // what does not fill a whole step is kept for the next tick
      const speed = request.speed ?? 1;
      for (pending += Math.min(request.milliseconds, MAX_TICK); pending >= STEP - 1e-9; pending -= STEP) simulation.step((STEP / 1000) * speed);
    }
    return { type: "state", state: simulation.state() };
  };
}
