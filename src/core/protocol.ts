import { resistorGrid } from "./circuits.ts";
import type { Circuit } from "./netlist.ts";
import { Simulation, type State } from "./simulation.ts";
import { Solver } from "./solver.ts";

export type Request =
  | { type: "ping" }
  | { type: "load"; circuit: Circuit }
  | { type: "set"; id: string; key: string; value: number | boolean }
  | { type: "replace"; id: string }
  | { type: "tick"; milliseconds: number }
  | { type: "speed"; side: number; milliseconds: number };

export type Response =
  | { type: "pong" }
  | { type: "state"; state: State }
  | { type: "speed"; nets: number; solves: number; perSecond: number; iterations: number; converged: boolean }
  | { type: "none" };

/** Length of one time step of the simulation, in milliseconds. */
export const STEP = 1;
/** A tick never catches up more than this, so a sleeping tab does not freeze when it wakes. */
const MAX_TICK = 100;

/** What the worker does. Kept here so that it can be tested and can run without a worker. */
export function createHost(now: () => number = () => performance.now()): (request: Request) => Response {
  let simulation: Simulation | undefined;
  let pending = 0;

  const speed = (side: number, milliseconds: number): Response => {
    const netlist = resistorGrid(side, 9);
    const source = netlist.elements[0];
    const solver = new Solver(netlist);
    let solves = 0;
    let iterations = 0;
    let converged = true;
    const start = now();
    let elapsed = 0;
    do {
      // the supply moves a little with every step, like a signal in a running circuit
      if (source.kind === "source") source.volts = 9 + Math.sin(solves / 50);
      const solution = solver.solve();
      solves++;
      iterations += solution.iterations;
      converged &&= solution.converged;
      elapsed = now() - start;
    } while (elapsed < milliseconds);
    return { type: "speed", nets: netlist.nets - 1, solves, perSecond: (solves / elapsed) * 1000, iterations: iterations / solves, converged };
  };

  return (request) => {
    if (request.type === "ping") return { type: "pong" };
    if (request.type === "speed") return speed(request.side, request.milliseconds);
    if (request.type === "load") simulation = new Simulation(request.circuit);
    if (!simulation) return { type: "none" };
    if (request.type === "set") simulation.set(request.id, request.key, request.value);
    if (request.type === "replace") simulation.replace(request.id);
    if (request.type === "tick") {
      // what does not fill a whole step is kept for the next tick
      for (pending += Math.min(request.milliseconds, MAX_TICK); pending >= STEP; pending -= STEP) simulation.step(STEP / 1000);
    }
    return { type: "state", state: simulation.state() };
  };
}
