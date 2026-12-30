import { firstLight, referenceCurrent, resistorGrid } from "./circuits.ts";
import { solve, type Solution } from "./solver.ts";

export type Request =
  | { type: "ping" }
  | { type: "light"; volts: number; ohms: number }
  | { type: "speed"; side: number; milliseconds: number };

export type Response =
  | { type: "pong" }
  | { type: "light"; current: number; reference: number; ledVolts: number; iterations: number; converged: boolean }
  | { type: "speed"; nets: number; solves: number; perSecond: number; iterations: number; converged: boolean };

/** What the worker does. Kept here so that it can be tested and can run without a worker. */
export function handle(request: Request, now: () => number = () => performance.now()): Response {
  if (request.type === "ping") return { type: "pong" };
  if (request.type === "light") {
    const s = solve(firstLight(request.volts, request.ohms));
    return {
      type: "light",
      current: s.currents[2],
      reference: referenceCurrent(request.volts, request.ohms),
      ledVolts: s.volts[2],
      iterations: s.iterations,
      converged: s.converged,
    };
  }
  const netlist = resistorGrid(request.side, 9);
  const source = netlist.elements[0];
  let solution: Solution | undefined;
  let solves = 0;
  let iterations = 0;
  let converged = true;
  const start = now();
  let elapsed = 0;
  do {
    // the supply moves a little with every step, like a signal in a running circuit
    if (source.kind === "source") source.volts = 9 + Math.sin(solves / 50);
    solution = solve(netlist, solution);
    solves++;
    iterations += solution.iterations;
    converged &&= solution.converged;
    elapsed = now() - start;
  } while (elapsed < request.milliseconds);
  return {
    type: "speed",
    nets: netlist.nets - 1,
    solves,
    perSecond: (solves / elapsed) * 1000,
    iterations: iterations / solves,
    converged,
  };
}
