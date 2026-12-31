import { CATALOG } from "./catalog.ts";
import type { Settings } from "./module.ts";
import type { Element, Netlist } from "./solver.ts";

export interface Part {
  id: string;
  type: string;
  settings?: Settings;
}

/** A wire connects two pins, written as "id.pin". */
export type Wire = [string, string];

/** What a file will store. */
export interface Circuit {
  modules: Part[];
  wires: Wire[];
}

export interface Placed {
  id: string;
  type: string;
  settings: Settings;
  /** Net of every pin, in the order of the pins of the type. */
  nets: number[];
  /** Position of its elements in the netlist. */
  first: number;
  count: number;
}

export interface Compiled {
  netlist: Netlist;
  modules: Placed[];
  /** Pins without a wire. */
  loose: string[];
}

/** Turns modules and wires into numbered nets and elements. Ground is net 0. */
export function compile(circuit: Circuit): Compiled {
  const parent = new Map<string, string>();
  const find = (pin: string): string => {
    const up = parent.get(pin);
    if (up === undefined) throw new Error(`unknown pin ${pin}`);
    if (up === pin) return pin;
    const root = find(up);
    parent.set(pin, root);
    return root;
  };
  const types = circuit.modules.map((part) => {
    const type = CATALOG[part.type];
    if (!type) throw new Error(`unknown module type ${part.type}`);
    for (const pin of type.pins) {
      const name = `${part.id}.${pin.name}`;
      if (parent.has(name)) throw new Error(`id ${part.id} is used twice`);
      parent.set(name, name);
    }
    return type;
  });
  circuit.modules.forEach((part, i) => {
    for (const [first, ...others] of types[i].strips ?? []) {
      for (const other of others) parent.set(find(`${part.id}.${other}`), find(`${part.id}.${first}`));
    }
  });
  const wired = new Set<string>();
  for (const [from, to] of circuit.wires) {
    parent.set(find(from), find(to));
    wired.add(from).add(to);
  }

  // Ground symbols decide what 0 V is. Without one it is the minus pole of the first supply or battery.
  const grounds = circuit.modules.filter((part) => part.type === "ground").map((part) => find(`${part.id}.gnd`));
  if (!grounds.length) {
    const of = (type: string) => circuit.modules.find((part) => part.type === type);
    const supply = of("supply") ?? of("battery");
    const generator = of("generator");
    if (supply) grounds.push(find(`${supply.id}.minus`));
    else if (generator) grounds.push(find(`${generator.id}.gnd`));
  }
  const numbers = new Map<string, number>(grounds.map((root) => [root, 0]));
  let nets = 1;
  const net = (pin: string) => {
    const root = find(pin);
    if (!numbers.has(root)) numbers.set(root, nets++);
    return numbers.get(root)!;
  };

  const elements: Element[] = [];
  const modules = circuit.modules.map((part, i): Placed => {
    const type = types[i];
    const settings = { ...type.settings, ...part.settings };
    const pins = type.pins.map((pin) => net(`${part.id}.${pin.name}`));
    const own = type.elements(pins, settings);
    const first = elements.length;
    elements.push(...own);
    return { id: part.id, type: part.type, settings, nets: pins, first, count: own.length };
  });
  return { netlist: { nets, elements }, modules, loose: [...parent.keys()].filter((pin) => !wired.has(pin)) };
}
