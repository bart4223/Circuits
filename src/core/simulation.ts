import { CATALOG } from "./catalog.ts";
import { readingOf, type Load } from "./module.ts";
import { compile, type Circuit, type Compiled, type Placed } from "./netlist.ts";
import { Solver } from "./solver.ts";

/** Current from a supply above this counts as a short circuit. */
const SHORT_AMPS = 1;
const OPEN_AMPS = 1e-6;
/** Seconds to cool down from the edge of burning out. */
const COOLING = 2;

export interface ModuleState {
  volts: number[];
  /** Current of its first element, 0 for modules without one. */
  current: number;
  /** 0 is cold, 1 burns out. */
  heat: number;
  broken?: Load["what"];
  /** A supply at its current limit. */
  limited?: boolean;
}

export interface State {
  time: number;
  converged: boolean;
  modules: Record<string, ModuleState>;
  warnings: string[];
}

/** A running circuit: advances in time, heats up overloaded parts and breaks them. */
export class Simulation {
  private readonly compiled: Compiled;
  private readonly solver: Solver;
  private readonly heat = new Map<string, number>();
  private readonly broken = new Map<string, Load["what"]>();
  time = 0;

  /** After a change of the wiring, `previous` hands over heat and damage of the parts that are still there. */
  constructor(circuit: Circuit, previous?: Simulation) {
    this.compiled = compile(circuit);
    if (previous) {
      this.time = previous.time;
      for (const part of this.compiled.modules) {
        if (!previous.compiled.modules.some((m) => m.id === part.id && m.type === part.type)) continue;
        const heat = previous.heat.get(part.id);
        const broken = previous.broken.get(part.id);
        if (heat !== undefined) this.heat.set(part.id, heat);
        if (broken === undefined) continue;
        this.broken.set(part.id, broken);
        for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = true;
      }
    }
    this.solver = new Solver(this.compiled.netlist);
    this.solver.solve();
  }

  private part(id: string): Placed {
    const part = this.compiled.modules.find((m) => m.id === id);
    if (!part) throw new Error(`unknown module ${id}`);
    return part;
  }

  /** Changes a setting without touching the wiring. */
  set(id: string, key: string, value: number | boolean | string): void {
    const part = this.part(id);
    part.settings[key] = value;
    const elements = CATALOG[part.type].elements(part.nets, part.settings);
    elements.forEach((element, i) => {
      element.broken = this.broken.has(id);
      this.compiled.netlist.elements[part.first + i] = element;
    });
    this.solver.solve();
  }

  /** Puts a new part where a broken one was. */
  replace(id: string): void {
    const part = this.part(id);
    this.broken.delete(id);
    this.heat.delete(id);
    for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = false;
    this.solver.solve();
  }

  /** One time step. An overload of twice the rating breaks a part after one second, more is quicker. */
  step(seconds: number): void {
    const solution = this.solver.solve();
    this.time += seconds;
    let changed = false;
    for (const part of this.compiled.modules) {
      const type = CATALOG[part.type];
      if (!type.loads || this.broken.has(part.id)) continue;
      const loads = type.loads(readingOf(part.nets, part.first, part.count, solution), part.settings);
      const worst = loads.reduce((a, b) => (b.ratio > a.ratio ? b : a));
      const before = this.heat.get(part.id) ?? 0;
      const heat = worst.ratio > 1 ? before + (worst.ratio - 1) * seconds : Math.max(0, before - seconds / COOLING);
      this.heat.set(part.id, Math.min(1, heat));
      if (heat >= 1) {
        this.broken.set(part.id, worst.what);
        for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = true;
        changed = true;
      }
    }
    if (changed) this.solver.solve();
  }

  state(): State {
    const { solution, netlist } = this.solver;
    const modules: Record<string, ModuleState> = {};
    const warnings: string[] = [];
    for (const part of this.compiled.modules) {
      const reading = readingOf(part.nets, part.first, part.count, solution);
      const current = reading.currents[0] ?? 0;
      modules[part.id] = {
        volts: reading.volts,
        current,
        heat: this.heat.get(part.id) ?? 0,
        broken: this.broken.get(part.id),
        limited: !!solution.limited[part.first] && netlist.elements[part.first]?.kind === "source",
      };
      const source = netlist.elements[part.first];
      if (part.type !== "supply" || source.kind !== "source" || source.volts === 0) continue;
      const short = source.plus === source.minus || current > SHORT_AMPS;
      const limited = modules[part.id].limited;
      if (short || (limited && Math.abs(reading.volts[0] - reading.volts[1]) < 0.5)) warnings.push(`Short circuit at ${part.id}`);
      else if (limited) warnings.push(`${part.id} limits the current`);
      else if (Math.abs(current) < OPEN_AMPS) warnings.push(`Open circuit: no current from ${part.id}`);
    }
    for (const [id, what] of this.broken) warnings.push(`${id} burnt out (${what})`);
    return { time: this.time, converged: solution.converged, modules, warnings };
  }
}
