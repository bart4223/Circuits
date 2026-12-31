import { plan, solvePlanned, type Plan } from "./linear.ts";
import { VT, type LedModel } from "./led.ts";

/**
 * Nets are numbered, net 0 is ground. A source always has an internal resistance.
 * Elements can be changed between two solves (ohms, volts, closed, broken), their nets cannot.
 * A resistance or capacitance per time step is part of the matrix, so the step may change too.
 */
export type Element = { broken?: boolean } & (
  | { kind: "resistor"; a: number; b: number; ohms: number }
  | { kind: "switch"; a: number; b: number; closed: boolean }
  /** With a `limit` it never delivers more current than that, and lets its voltage drop instead. */
  | { kind: "source"; plus: number; minus: number; volts: number; ohms: number; limit?: number }
  | { kind: "current"; from: number; to: number; amps: number }
  | { kind: "diode"; anode: number; cathode: number; model: LedModel }
  /** `volts` is its charge, the voltage from a to b that the last time step left behind. */
  | { kind: "capacitor"; a: number; b: number; farads: number; volts: number }
);

export interface Netlist {
  nets: number;
  elements: Element[];
}

export interface Solution {
  converged: boolean;
  iterations: number;
  /** Voltage of every net against ground. */
  volts: Float64Array;
  /** Current through every element: a to b, anode to cathode, from to to, or out of the plus pole. */
  currents: Float64Array;
  /** 1 for a source that is at its current limit. */
  limited: Uint8Array;
}

const MAX_ITERATIONS = 100;
/** A solve without a time step looks at this short instant, in which no capacitor changes its charge. */
const INSTANT = 1e-9;
const TOLERANCE = 1e-7;
/** A very high resistance from every net to ground, so that an unconnected part does not break the system. */
const GMIN = 1e-11;
const CLOSED_OHMS = 0.01;
/** A source at its limit is not an ideal current source, so that two of them in a row stay solvable. */
const LIMITED_SIEMENS = 1e-6;

const terminals = (e: Element): [number, number] =>
  e.kind === "source" ? [e.plus, e.minus]
  : e.kind === "current" ? [e.from, e.to]
  : e.kind === "diode" ? [e.anode, e.cathode]
  : [e.a, e.b];

/** Limits the step of a diode voltage, otherwise Newton-Raphson overshoots into huge exponentials (as in SPICE). */
function limit(next: number, last: number, nvt: number, is: number): number {
  const critical = nvt * Math.log(nvt / (Math.SQRT2 * is));
  if (next <= critical || Math.abs(next - last) <= 2 * nvt) return next;
  if (last <= 0) return nvt * Math.log(next / nvt);
  const arg = 1 + (next - last) / nvt;
  return arg > 0 ? last + nvt * Math.log(arg) : critical;
}

/**
 * Modified Nodal Analysis. Build it once per wiring and call solve() for every instant:
 * it keeps its plan and starts from the last result.
 */
export class Solver {
  readonly netlist: Netlist;
  private readonly plan: Plan;
  private readonly a: Float64Array;
  private readonly base: Float64Array;
  private readonly fixed: Float64Array;
  private readonly x: Float64Array;
  private readonly diode: Float64Array;
  readonly solution: Solution;

  constructor(netlist: Netlist) {
    this.netlist = netlist;
    const size = netlist.nets - 1;
    const pairs: [number, number][] = [];
    for (const e of netlist.elements) {
      const [p, q] = terminals(e);
      if (p && q) pairs.push([p - 1, q - 1]);
    }
    this.plan = plan(size, pairs);
    this.a = new Float64Array(size * size);
    this.base = new Float64Array(size * size);
    this.fixed = new Float64Array(size);
    this.x = new Float64Array(size);
    this.diode = new Float64Array(netlist.elements.length);
    this.solution = {
      converged: false,
      iterations: 0,
      volts: new Float64Array(netlist.nets),
      currents: new Float64Array(netlist.elements.length),
      limited: new Uint8Array(netlist.elements.length),
    };
  }

  private conductance(m: Float64Array, p: number, q: number, g: number): void {
    const size = this.plan.size;
    // both ends on the same net: nothing flows
    if (p === q) return;
    if (p) m[(p - 1) * size + p - 1] += g;
    if (q) m[(q - 1) * size + q - 1] += g;
    if (p && q) {
      m[(p - 1) * size + q - 1] -= g;
      m[(q - 1) * size + p - 1] -= g;
    }
  }

  private inject(b: Float64Array, from: number, to: number, amps: number): void {
    if (from) b[from - 1] -= amps;
    if (to) b[to - 1] += amps;
  }

  /** Solves for the end of a time step of `seconds`. The charge of the capacitors stays as it is. */
  solve(seconds = INSTANT): Solution {
    const { nets, elements } = this.netlist;
    const { a, base, fixed, x, diode, solution } = this;
    const { volts, currents, limited } = solution;
    const used = this.plan.used;

    // everything that is linear does not change while iterating
    for (let i = 0; i < used.length; i++) base[used[i]] = 0;
    fixed.fill(0);
    for (let net = 1; net < nets; net++) this.conductance(base, net, 0, GMIN);
    for (const e of elements) {
      if (e.broken) continue;
      if (e.kind === "resistor") this.conductance(base, e.a, e.b, 1 / e.ohms);
      else if (e.kind === "switch") {
        if (e.closed) this.conductance(base, e.a, e.b, 1 / CLOSED_OHMS);
      } else if (e.kind === "source") {
        // one with a limit changes its behaviour while iterating
        if (e.limit !== undefined) continue;
        this.conductance(base, e.plus, e.minus, 1 / e.ohms);
        this.inject(fixed, e.minus, e.plus, e.volts / e.ohms);
      } else if (e.kind === "current") this.inject(fixed, e.from, e.to, e.amps);
      else if (e.kind === "capacitor") {
        // backward Euler: a resistor and a current source that hold the last charge
        this.conductance(base, e.a, e.b, e.farads / seconds);
        this.inject(fixed, e.b, e.a, (e.farads / seconds) * e.volts);
      }
    }

    let converged = false;
    let iterations = 0;
    while (!converged && iterations < MAX_ITERATIONS) {
      iterations++;
      for (let i = 0; i < used.length; i++) a[used[i]] = base[used[i]];
      x.set(fixed);
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "source" || e.limit === undefined || e.broken) continue;
        const g = limited[i] ? LIMITED_SIEMENS : 1 / e.ohms;
        // the current at 0 V between the poles
        const amps = limited[i] ? e.limit + g * (e.volts - e.limit * e.ohms) : e.volts / e.ohms;
        this.conductance(a, e.plus, e.minus, g);
        this.inject(x, e.minus, e.plus, amps);
      }
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "diode" || e.broken) continue;
        // the diode becomes a resistor and a current source that match it at the present voltage
        const nvt = e.model.n * VT;
        const exp = Math.exp(diode[i] / nvt);
        const g = (e.model.is * exp) / nvt + GMIN;
        this.conductance(a, e.anode, e.cathode, g);
        this.inject(x, e.anode, e.cathode, e.model.is * (exp - 1) - g * diode[i]);
      }
      solvePlanned(this.plan, a, x);

      converged = true;
      for (let net = 1; net < nets; net++) {
        if (Math.abs(x[net - 1] - volts[net]) > TOLERANCE) converged = false;
        volts[net] = x[net - 1];
      }
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "source" || e.limit === undefined || e.broken) continue;
        // above this voltage the limit is not reached
        const over = volts[e.plus] - volts[e.minus] > e.volts - e.limit * e.ohms + TOLERANCE;
        const next = over ? 0 : 1;
        if (next !== limited[i]) converged = false;
        limited[i] = next;
      }
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "diode" || e.broken) continue;
        const wanted = volts[e.anode] - volts[e.cathode];
        const next = limit(wanted, diode[i], e.model.n * VT, e.model.is);
        if (Math.abs(next - wanted) > TOLERANCE) converged = false;
        diode[i] = next;
      }
    }

    for (let i = 0; i < elements.length; i++) {
      const e = elements[i];
      if (e.broken) currents[i] = 0;
      else if (e.kind === "resistor") currents[i] = (volts[e.a] - volts[e.b]) / e.ohms;
      else if (e.kind === "switch") currents[i] = e.closed ? (volts[e.a] - volts[e.b]) / CLOSED_OHMS : 0;
      else if (e.kind === "source") {
        const v = volts[e.plus] - volts[e.minus];
        currents[i] = limited[i] && e.limit !== undefined
          ? e.limit + LIMITED_SIEMENS * (e.volts - e.limit * e.ohms - v)
          : (e.volts - v) / e.ohms;
      }
      else if (e.kind === "current") currents[i] = e.amps;
      else if (e.kind === "capacitor") currents[i] = (e.farads / seconds) * (volts[e.a] - volts[e.b] - e.volts);
      else currents[i] = e.model.is * (Math.exp((volts[e.anode] - volts[e.cathode]) / (e.model.n * VT)) - 1);
    }
    solution.converged = converged;
    solution.iterations = iterations;
    return solution;
  }
}

export function solve(netlist: Netlist): Solution {
  return new Solver(netlist).solve();
}
