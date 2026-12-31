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
  /** A bipolar transistor, `sign` 1 for NPN and -1 for PNP. */
  | { kind: "transistor"; c: number; b: number; e: number; sign: 1 | -1 }
  /** An output of a chip: connected to `high` at level 1, to `low` at 0, open at -1. */
  | { kind: "drive"; pin: number; high: number; low: number; ohms: number; level: number }
  | { kind: "opamp"; plus: number; minus: number; out: number; vneg: number; vpos: number; ohms: number }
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
const MAX_ROUNDS = 120;
/** A solve without a time step looks at this short instant, in which no capacitor changes its charge. */
const INSTANT = 1e-9;
const TOLERANCE = 1e-7;
/** A very high resistance from every net to ground, so that an unconnected part does not break the system. */
const GMIN = 1e-11;
const CLOSED_OHMS = 0.01;
/** A source at its limit is not an ideal current source, so that two of them in a row stay solvable. */
const LIMITED_SIEMENS = 1e-6;

const terminals = (e: Exclude<Element, { kind: "transistor" | "drive" | "opamp" }>): [number, number] =>
  e.kind === "source" ? [e.plus, e.minus]
  : e.kind === "current" ? [e.from, e.to]
  : e.kind === "diode" ? [e.anode, e.cathode]
  : [e.a, e.b];

/** Gain of an op-amp and how close its output comes to the negative and the positive supply. */
export const OPAMP = { gain: 1e5, low: 0.05, high: 1.2, supply: 2 };
/** Where the output of an op-amp is: following its inputs, at one of its ends, or without supply. */
const LINEAR = 0, HIGH = 1, LOW = -1, OFF = 2;

/** A small signal transistor: saturation current and current gain forwards and backwards. */
export const TRANSISTOR = { is: 1e-14, forward: 200, reverse: 2 };

/**
 * Currents into the collector and into the base after Ebers and Moll, for the voltages at the pins.
 * What flows out of the emitter is their sum.
 */
export function transistorCurrents(sign: number, c: number, b: number, e: number): { collector: number; base: number } {
  const { is, forward, reverse } = TRANSISTOR;
  const ahead = is * (Math.exp((sign * (b - e)) / VT) - 1);
  const back = is * (Math.exp((sign * (b - c)) / VT) - 1);
  return { collector: sign * (ahead - back * (1 + 1 / reverse)), base: sign * (ahead / forward + back / reverse) };
}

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
  /** The second junction of a transistor, base to collector; `diode` holds base to emitter. */
  private readonly junction: Float64Array;
  private readonly held: [Float64Array, Float64Array];
  /** Per element: the range an op-amp is in, and whether it has already jumped to the other end. */
  private readonly range: Int8Array;
  private readonly jumped: Uint8Array;
  private iterations = 0;
  readonly solution: Solution;

  constructor(netlist: Netlist) {
    this.netlist = netlist;
    const size = netlist.nets - 1;
    const pairs: [number, number][] = [];
    const couple = (p: number, q: number) => {
      if (p && q) pairs.push([p - 1, q - 1]);
    };
    for (const e of netlist.elements) {
      if (e.kind === "transistor") {
        couple(e.c, e.b);
        couple(e.b, e.e);
        couple(e.c, e.e);
      } else if (e.kind === "drive") {
        couple(e.pin, e.high);
        couple(e.pin, e.low);
      } else if (e.kind === "opamp") {
        const nets = [e.out, e.plus, e.minus, e.vneg, e.vpos];
        nets.forEach((p, i) => nets.slice(i + 1).forEach((q) => couple(p, q)));
      } else couple(...terminals(e));
    }
    this.plan = plan(size, pairs);
    this.a = new Float64Array(size * size);
    this.base = new Float64Array(size * size);
    this.fixed = new Float64Array(size);
    this.x = new Float64Array(size);
    this.diode = new Float64Array(netlist.elements.length);
    this.junction = new Float64Array(netlist.elements.length);
    this.range = new Int8Array(netlist.elements.length);
    this.jumped = new Uint8Array(netlist.elements.length);
    this.held = [new Float64Array(netlist.elements.length), new Float64Array(netlist.elements.length)];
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

  /**
   * Newton-Raphson from the present voltages. `hold` is a conductance across every transistor junction
   * that pulls it towards the voltage it had before, 0 for the circuit as it really is.
   */
  private iterate(hold: number): boolean {
    const { nets, elements } = this.netlist;
    const { a, base, fixed, x, diode, junction, held, solution } = this;
    const { volts, limited } = solution;
    const used = this.plan.used;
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
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind === "transistor" && !e.broken) this.transistor(e, diode[i], junction[i], a, x);
      }
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "opamp" || e.broken || this.range[i] === OFF) continue;
        const g = 1 / e.ohms;
        const { low, high } = this.ends(e);
        this.conductance(a, e.out, e.vneg, g);
        this.inject(x, e.vneg, e.out, g * (this.range[i] === HIGH ? high : this.range[i] === LOW ? low : (low + high) / 2));
        if (this.range[i] === LINEAR) {
          this.transfer(a, e.out, e.plus, e.minus, -g * OPAMP.gain);
          this.transfer(a, e.vneg, e.plus, e.minus, g * OPAMP.gain);
        }
      }
      if (hold) {
        for (let i = 0; i < elements.length; i++) {
          const e = elements[i];
          if (e.kind !== "transistor" || e.broken) continue;
          for (const [memory, other] of [[held[0], e.e], [held[1], e.c]] as const) {
            this.conductance(a, e.b, other, hold);
            this.inject(x, other, e.b, hold * e.sign * memory[i]);
          }
        }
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
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "opamp" || e.broken) continue;
        const next = this.nextRange(e, i);
        if (next !== this.range[i]) converged = false;
        this.range[i] = next;
      }
      for (let i = 0; i < elements.length; i++) {
        const e = elements[i];
        if (e.kind !== "transistor" || e.broken) continue;
        for (const [memory, other] of [[diode, e.e], [junction, e.c]] as const) {
          const wanted = e.sign * (volts[e.b] - volts[other]);
          const next = limit(wanted, memory[i], VT, TRANSISTOR.is);
          if (Math.abs(next - wanted) > TOLERANCE) converged = false;
          memory[i] = next;
        }
      }
    }
    this.iterations = iterations;
    return converged;
  }

  /** The lowest and highest output of an op-amp, above its negative supply. */
  private ends(e: Extract<Element, { kind: "opamp" }>): { low: number; high: number } {
    const supply = this.solution.volts[e.vpos] - this.solution.volts[e.vneg];
    return { low: OPAMP.low, high: Math.max(OPAMP.low, supply - OPAMP.high) };
  }

  /**
   * An output at one end first tries the other one, which is right for feedback that makes it switch;
   * only if that does not fit either it follows its inputs, as with negative feedback.
   */
  private nextRange(e: Extract<Element, { kind: "opamp" }>, i: number): number {
    const { volts } = this.solution;
    if (volts[e.vpos] - volts[e.vneg] < OPAMP.supply) return OFF;
    const { low, high } = this.ends(e);
    const wanted = (low + high) / 2 + OPAMP.gain * (volts[e.plus] - volts[e.minus]);
    const range = this.range[i];
    if (range === OFF) return LINEAR;
    if (range === LINEAR) return wanted > high + TOLERANCE ? HIGH : wanted < low - TOLERANCE ? LOW : LINEAR;
    if (range === HIGH ? wanted >= high : wanted <= low) return range;
    if (this.jumped[i]) return LINEAR;
    this.jumped[i] = 1;
    return -range;
  }

  /**
   * In a circuit like a multivibrator the transistors can flip within no time at all, and Newton-Raphson
   * does not find the other side. Then the junctions are only allowed to move bit by bit, as their own
   * small capacitance would let them, and are let go more and more.
   */
  private creep(): boolean {
    const state = [this.solution.volts, this.solution.limited, this.diode, this.junction] as const;
    let total = 0;
    let hold = 0.1;
    this.held[0].set(this.diode);
    this.held[1].set(this.junction);
    for (let round = 0; round < MAX_ROUNDS && hold > 1e-7; round++) {
      const before = state.map((values) => values.slice());
      const converged = this.iterate(hold);
      total += this.iterations;
      if (converged) {
        this.held[0].set(this.diode);
        this.held[1].set(this.junction);
        hold /= 3;
      } else {
        state.forEach((values, i) => values.set(before[i]));
        hold *= 8;
      }
    }
    const converged = this.iterate(0);
    this.iterations += total;
    return converged;
  }

  /** A current into the net `row` that grows with `g` times the voltage from `q` to `p`. */
  private transfer(m: Float64Array, row: number, p: number, q: number, g: number): void {
    const size = this.plan.size;
    if (!row) return;
    if (p) m[(row - 1) * size + p - 1] += g;
    if (q) m[(row - 1) * size + q - 1] -= g;
  }

  /** A transistor becomes resistors, controlled sources and current sources that match it at the present voltages. */
  private transistor(e: Extract<Element, { kind: "transistor" }>, ube: number, ubc: number, a: Float64Array, x: Float64Array): void {
    const { is, forward, reverse } = TRANSISTOR;
    const exps = [Math.exp(ube / VT), Math.exp(ubc / VT)];
    const [gf, gr] = exps.map((exp) => (is * exp) / VT + GMIN);
    const [ahead, back] = exps.map((exp) => is * (exp - 1));
    const share = 1 + 1 / reverse;
    // collector and base current as: conductance × voltage + what is left
    const collector = e.sign * (ahead - back * share - gf * ube + gr * share * ubc);
    const base = e.sign * (ahead / forward + back / reverse - (gf / forward) * ube - (gr / reverse) * ubc);
    const rows: [number, number, number, number][] = [
      [e.c, gf, -gr * share, collector],
      [e.b, gf / forward, gr / reverse, base],
      [e.e, -gf * (1 + 1 / forward), gr * (share - 1 / reverse), -collector - base],
    ];
    for (const [row, fromEmitter, fromCollector, rest] of rows) {
      this.transfer(a, row, e.b, e.e, fromEmitter);
      this.transfer(a, row, e.b, e.c, fromCollector);
      if (row) x[row - 1] -= rest;
    }
  }

  private inject(b: Float64Array, from: number, to: number, amps: number): void {
    if (from) b[from - 1] -= amps;
    if (to) b[to - 1] += amps;
  }

  /** Solves for the end of a time step of `seconds`. The charge of the capacitors stays as it is. */
  solve(seconds = INSTANT): Solution {
    const { nets, elements } = this.netlist;
    const { a, base, fixed, x, diode, junction, solution } = this;
    const { volts, currents, limited } = solution;
    const used = this.plan.used;

    // everything that is linear does not change while iterating
    for (let i = 0; i < used.length; i++) base[used[i]] = 0;
    fixed.fill(0);
    for (let net = 1; net < nets; net++) this.conductance(base, net, 0, GMIN);
    for (const e of elements) {
      if (e.broken) continue;
      if (e.kind === "resistor") this.conductance(base, e.a, e.b, 1 / e.ohms);
      else if (e.kind === "drive") {
        if (e.level >= 0) this.conductance(base, e.pin, e.level ? e.high : e.low, 1 / e.ohms);
      } else if (e.kind === "switch") {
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

    let iterations = 0;
    this.jumped.fill(0);
    let converged = this.iterate(0);
    iterations += this.iterations;
    if (!converged && elements.some((e) => e.kind === "transistor")) {
      converged = this.creep();
      iterations += this.iterations;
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
      else if (e.kind === "drive") currents[i] = e.level < 0 ? 0 : (volts[e.level ? e.high : e.low] - volts[e.pin]) / e.ohms;
      else if (e.kind === "opamp") {
        const { low, high } = this.ends(e);
        const range = this.range[i];
        const source = range === HIGH ? high : range === LOW ? low : (low + high) / 2 + OPAMP.gain * (volts[e.plus] - volts[e.minus]);
        currents[i] = range === OFF ? 0 : (volts[e.vneg] + source - volts[e.out]) / e.ohms;
      }
      else if (e.kind === "transistor") currents[i] = transistorCurrents(e.sign, volts[e.c], volts[e.b], volts[e.e]).collector;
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
