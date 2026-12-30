import { solveLinear } from "./linear.ts";
import { VT, type LedModel } from "./led.ts";

/** Nets are numbered, net 0 is ground. */
export type Element =
  | { kind: "resistor"; a: number; b: number; ohms: number }
  | { kind: "source"; plus: number; minus: number; volts: number }
  | { kind: "led"; anode: number; cathode: number; model: LedModel };

export interface Netlist {
  nets: number;
  elements: Element[];
}

export interface Solution {
  converged: boolean;
  iterations: number;
  /** Voltage of every net against ground. */
  volts: Float64Array;
  /** Current through every element, from a to b, anode to cathode, or out of the plus pole of a source. */
  currents: Float64Array;
}

const MAX_ITERATIONS = 100;
const TOLERANCE = 1e-9;
/** A very high resistance from every net to ground, so that an unconnected part does not break the system. */
const GMIN = 1e-12;

/** Limits the step of a diode voltage, otherwise Newton-Raphson overshoots into huge exponentials (as in SPICE). */
function limit(next: number, last: number, nvt: number, is: number): number {
  const critical = nvt * Math.log(nvt / (Math.SQRT2 * is));
  if (next <= critical || Math.abs(next - last) <= 2 * nvt) return next;
  if (last <= 0) return nvt * Math.log(next / nvt);
  const arg = 1 + (next - last) / nvt;
  return arg > 0 ? last + nvt * Math.log(arg) : critical;
}

/**
 * Modified Nodal Analysis for one instant. Pass the previous solution to start from it,
 * then a small change needs only a few iterations.
 */
export function solve(netlist: Netlist, previous?: Solution): Solution {
  const { nets, elements } = netlist;
  const sources = elements.filter((e) => e.kind === "source").length;
  const size = nets - 1 + sources;
  const a = new Float64Array(size * size);
  const b = new Float64Array(size);
  const volts = new Float64Array(nets);
  if (previous && previous.volts.length === nets) volts.set(previous.volts);
  const diode = elements.map((e) => (e.kind === "led" ? volts[e.anode] - volts[e.cathode] : 0));
  const currents = new Float64Array(elements.length);

  const conductance = (p: number, q: number, g: number) => {
    if (p) a[(p - 1) * size + p - 1] += g;
    if (q) a[(q - 1) * size + q - 1] += g;
    if (p && q) {
      a[(p - 1) * size + q - 1] -= g;
      a[(q - 1) * size + p - 1] -= g;
    }
  };

  let converged = false;
  let iterations = 0;
  let x = new Float64Array(size);
  while (!converged && iterations < MAX_ITERATIONS) {
    iterations++;
    a.fill(0);
    b.fill(0);
    for (let net = 1; net < nets; net++) conductance(net, 0, GMIN);
    let row = nets - 1;
    elements.forEach((e, i) => {
      if (e.kind === "resistor") {
        conductance(e.a, e.b, 1 / e.ohms);
      } else if (e.kind === "source") {
        if (e.plus) { a[(e.plus - 1) * size + row] += 1; a[row * size + e.plus - 1] += 1; }
        if (e.minus) { a[(e.minus - 1) * size + row] -= 1; a[row * size + e.minus - 1] -= 1; }
        b[row] = e.volts;
        row++;
      } else {
        // the LED becomes a resistor and a current source that match it at the present voltage
        const nvt = e.model.n * VT;
        const exp = Math.exp(diode[i] / nvt);
        const g = (e.model.is * exp) / nvt + GMIN;
        const rest = e.model.is * (exp - 1) - g * diode[i];
        conductance(e.anode, e.cathode, g);
        if (e.anode) b[e.anode - 1] -= rest;
        if (e.cathode) b[e.cathode - 1] += rest;
      }
    });
    x = b.slice();
    if (!solveLinear(a, x, size)) break;

    converged = true;
    for (let net = 1; net < nets; net++) {
      if (Math.abs(x[net - 1] - volts[net]) > TOLERANCE) converged = false;
      volts[net] = x[net - 1];
    }
    elements.forEach((e, i) => {
      if (e.kind !== "led") return;
      const wanted = volts[e.anode] - volts[e.cathode];
      const next = limit(wanted, diode[i], e.model.n * VT, e.model.is);
      if (Math.abs(next - wanted) > TOLERANCE) converged = false;
      diode[i] = next;
    });
  }

  let row = nets - 1;
  elements.forEach((e, i) => {
    if (e.kind === "resistor") currents[i] = (volts[e.a] - volts[e.b]) / e.ohms;
    else if (e.kind === "source") currents[i] = -x[row++];
    else currents[i] = e.model.is * (Math.exp(diode[i] / (e.model.n * VT)) - 1);
  });
  return { converged, iterations, volts, currents };
}
