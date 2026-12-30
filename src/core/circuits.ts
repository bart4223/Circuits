import { RED_LED, VT, ledCurrent, type LedModel } from "./led.ts";
import type { Circuit } from "./netlist.ts";
import type { Element, Netlist } from "./solver.ts";

export interface FirstLight {
  ohms: number;
  on: boolean;
  /** Takes away the wire back to the supply. */
  open: boolean;
  /** A wire from plus to minus. */
  short: boolean;
}

/** The first circuit: supply → resistor → LED → back. */
export function firstLight({ ohms, on, open, short }: FirstLight): Circuit {
  const circuit: Circuit = {
    modules: [
      { id: "psu1", type: "supply", settings: { on } },
      { id: "r1", type: "resistor", settings: { ohms } },
      { id: "d1", type: "led" },
      { id: "gnd1", type: "ground" },
    ],
    wires: [["psu1.plus", "r1.a"], ["r1.b", "d1.anode"], ["psu1.minus", "gnd1.gnd"]],
  };
  if (!open) circuit.wires.push(["d1.cathode", "psu1.minus"]);
  if (short) circuit.wires.push(["psu1.plus", "psu1.minus"]);
  return circuit;
}

/**
 * Reference for a source, a resistor and an LED in a loop, without the solver: finds the current
 * by bisection so that the voltages across resistor and LED add up to the supply.
 */
export function referenceCurrent(volts: number, ohms: number, model: LedModel = RED_LED): number {
  if (volts <= 0) return ledCurrent(model, 0);
  let low = 0;
  let high = volts / ohms;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    const total = mid * ohms + model.n * VT * Math.log(mid / model.is + 1);
    if (total > volts) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}

/** A generated circuit for the speed test: a grid of resistors with an LED to ground on every fourth net. */
export function resistorGrid(side: number, volts: number): Netlist {
  const net = (x: number, y: number) => 1 + y * side + x;
  const elements: Element[] = [{ kind: "source", plus: net(0, 0), minus: 0, volts, ohms: 0.5 }];
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (x + 1 < side) elements.push({ kind: "resistor", a: net(x, y), b: net(x + 1, y), ohms: 100 });
      if (y + 1 < side) elements.push({ kind: "resistor", a: net(x, y), b: net(x, y + 1), ohms: 100 });
      if ((y * side + x) % 4 === 3) elements.push({ kind: "diode", anode: net(x, y), cathode: 0, model: RED_LED });
    }
  }
  elements.push({ kind: "resistor", a: net(side - 1, side - 1), b: 0, ohms: 1000 });
  return { nets: side * side + 1, elements };
}
