import { CATALOG } from "./catalog.ts";
import { Flow } from "./flow.ts";
import { readingOf, type Load, type Outward } from "./module.ts";
import { compile, type Circuit, type Compiled, type Placed } from "./netlist.ts";
import { Solver, transistorCurrents, type Element } from "./solver.ts";
import type { Memory } from "./module.ts";

/** Current from a supply above this counts as a short circuit. */
const SHORT_AMPS = 1;
const OPEN_AMPS = 1e-6;
/** Seconds to cool down from the edge of burning out. */
const COOLING = 2;

export interface ModuleState extends Outward {
  volts: number[];
  /** Current of its first element, 0 for modules without one. */
  current: number;
  /** 0 is cold, 1 burns out. */
  heat: number;
  broken?: Load["what"];
  /** While it is more than the module stands: what, and how much of it is in use. */
  overload?: Load;
  /** A supply at its current limit. */
  limited?: boolean;
  /** Current of an LED, averaged since the last state: a fast blinking one looks dimmer. */
  average?: number;
  /** The averaged currents of the segments of a display. */
  glows?: number[];
  /** What a scope shows: the points of both channels, from the left edge of its screen. */
  trace?: [number[], number[]];
}

export interface State {
  time: number;
  /** Seconds in the circuit per second outside, below 1 in slow motion. */
  rate?: number;
  converged: boolean;
  modules: Record<string, ModuleState>;
  warnings: string[];
  /** The current in every wire of the circuit, positive from its first end, since the last state. */
  wires: number[];
}

/** Points across the screen of a scope. */
export const POINTS = 200;
/** Up to this many seconds per division a scope waits for a rising edge, slower ones roll. */
const TRIGGERED = 0.02;

/** The last two screens of what a scope has seen. */
interface Recording {
  timebase: number;
  next: number;
  a: number[];
  b: number[];
}

/** From the latest rising edge that still fills the screen, so that a repeating signal stands still. */
function screen({ timebase, a, b }: Recording): [number[], number[]] {
  let start = Math.max(0, a.length - POINTS);
  if (timebase <= TRIGGERED) {
    const low = Math.min(...a);
    const high = Math.max(...a);
    for (let i = start; high - low > 0.1 && i > 0; i--) {
      if (a[i - 1] < (low + high) / 2 && a[i] >= (low + high) / 2) {
        start = i;
        break;
      }
    }
  }
  return [a.slice(start, start + POINTS), b.slice(start, start + POINTS)];
}

/** A running circuit: advances in time, heats up overloaded parts and breaks them. */
export class Simulation {
  private readonly compiled: Compiled;
  private readonly solver: Solver;
  private readonly heat = new Map<string, number>();
  private readonly broken = new Map<string, Load["what"]>();
  private readonly records = new Map<string, Recording>();
  private readonly sums = new Map<string, { amps: number; steps: number }>();
  private readonly memories = new Map<string, Memory>();
  private readonly glows = new Map<string, number[]>();
  /** The latest overload of the parts that are still warm from one. */
  private readonly stress = new Map<string, Load>();
  private readonly flow: Flow;
  /** For every module: the number of its first pin, and its elements with pins in place of nets. */
  private readonly terminals: { pin: number; elements: Element[] }[];
  /** What flows out of every pin into the wiring, added up over the steps since the last state. */
  private readonly into: Float64Array;
  private steps = 0;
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
        const record = previous.records.get(part.id);
        if (record) this.records.set(part.id, record);
        const memory = previous.memories.get(part.id);
        if (memory) this.memories.set(part.id, memory);
        const old = previous.compiled.modules.find((m) => m.id === part.id)!;
        this.keepCharge(previous.compiled.netlist.elements[old.first], part);
        if (heat !== undefined) this.heat.set(part.id, heat);
        const stress = previous.stress.get(part.id);
        if (stress) this.stress.set(part.id, stress);
        if (broken === undefined) continue;
        this.broken.set(part.id, broken);
        for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = true;
      }
    }
    let pins = 0;
    const numbers = new Map<string, number>();
    const joined: number[][] = [];
    const grounds: number[] = [];
    this.terminals = this.compiled.modules.map((part) => {
      const type = CATALOG[part.type];
      const pin = pins;
      pins += type.pins.length;
      type.pins.forEach((p, i) => numbers.set(`${part.id}.${p.name}`, pin + i));
      for (const strip of type.strips ?? []) joined.push(strip.map((name) => numbers.get(`${part.id}.${name}`)!));
      // ground symbols are connected to each other without a wire
      if (part.type === "ground") grounds.push(pin);
      return { pin, elements: type.elements(type.pins.map((_, i) => i), part.settings) };
    });
    if (grounds.length) joined.push(grounds);
    this.flow = new Flow(pins, joined, circuit.wires.map(([a, b]) => [numbers.get(a)!, numbers.get(b)!]));
    this.into = new Float64Array(pins);
    this.solver = new Solver(this.compiled.netlist);
    this.drive();
    this.settle(false);
  }

  /** Sets the outputs of the chips for the present voltages, true if one of them changed. */
  private react(count: boolean, onlyFirst = false): boolean {
    let changed = false;
    for (const part of this.compiled.modules) {
      const type = CATALOG[part.type];
      if (!type.react || this.broken.has(part.id)) continue;
      let memory = this.memories.get(part.id);
      if (!memory) this.memories.set(part.id, (memory = {}));
      const levels = type.react(part.nets.map((net) => this.solver.solution.volts[net]), memory, part.settings, count);
      let n = 0;
      for (let i = part.first; i < part.first + part.count; i++) {
        const element = this.compiled.netlist.elements[i];
        if (element.kind !== "drive") continue;
        const level = levels[n++];
        if (element.level === level) continue;
        element.level = level;
        changed = true;
        // one at a time, so that two gates that hold each other come to rest
        if (onlyFirst) return true;
      }
    }
    return changed;
  }

  /** Solves after a change until the chips are at rest; an oscillator goes on with the time steps. */
  private settle(count = true): void {
    this.solver.solve();
    for (let i = 0; i < 100 && this.react(count, true); i++) this.solver.solve();
  }

  /** A capacitor takes its charge with it when its element is made anew. */
  private keepCharge(old: Element | undefined, part: Placed): void {
    const element = this.compiled.netlist.elements[part.first];
    if (old?.kind === "capacitor" && element?.kind === "capacitor") element.volts = old.volts;
  }

  private memory(id: string): Memory {
    let memory = this.memories.get(id);
    if (!memory) this.memories.set(id, (memory = {}));
    return memory;
  }

  /** Adds what every element passes on to the wiring at its pins. */
  private feed(): void {
    const { elements } = this.compiled.netlist;
    const { volts, currents } = this.solver.solution;
    const into = this.into;
    this.steps++;
    this.compiled.modules.forEach((part, n) => {
      const { pin, elements: shape } = this.terminals[n];
      for (let i = 0; i < part.count; i++) {
        const element = elements[part.first + i];
        const at = shape[i];
        const amps = currents[part.first + i];
        if (element.broken) continue;
        const pass = (from: number, to: number, value: number) => {
          into[pin + from] -= value;
          into[pin + to] += value;
        };
        if (at.kind === "resistor" || at.kind === "switch" || at.kind === "capacitor") pass(at.a, at.b, amps);
        else if (at.kind === "diode") pass(at.anode, at.cathode, amps);
        else if (at.kind === "source") pass(at.minus, at.plus, amps);
        else if (at.kind === "current") pass(at.from, at.to, amps);
        else if (at.kind === "drive" && element.kind === "drive") pass(element.level ? at.high : at.low, at.pin, amps);
        else if (at.kind === "opamp") pass(at.vneg, at.out, amps);
        else if (at.kind === "transistor" && element.kind === "transistor") {
          const { collector, base } = transistorCurrents(element.sign, volts[element.c], volts[element.b], volts[element.e]);
          pass(at.c, at.e, collector);
          pass(at.b, at.e, base);
        }
      }
    });
  }

  private wireCurrents(): number[] {
    // without a step since the last state the present instant is all there is
    if (!this.steps) this.feed();
    for (let i = 0; i < this.into.length; i++) this.into[i] /= this.steps;
    const currents = this.flow.currents(this.into);
    this.into.fill(0);
    this.steps = 0;
    return currents;
  }

  /** Sets the sources whose voltage changes with time, and what depends on the memory of a module. */
  private drive(): void {
    for (const part of this.compiled.modules) {
      const source = this.compiled.netlist.elements[part.first];
      const type = CATALOG[part.type];
      type.live?.(source, this.memory(part.id), part.settings, this.compiled.netlist.elements.slice(part.first, part.first + part.count));
      if (type.drive && source.kind === "source") source.volts = type.drive(part.settings, this.time);
    }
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
      const old = this.compiled.netlist.elements[part.first + i];
      this.compiled.netlist.elements[part.first + i] = element;
      if (i === 0) this.keepCharge(old, part);
      // an output stays as it is until the chip says otherwise
      if (old.kind === "drive" && element.kind === "drive") element.level = old.level;
    });
    // another time base makes the recorded points meaningless
    if (key === "timebase") this.records.delete(id);
    this.drive();
    this.settle();
  }

  /** Puts a new part where a broken one was. */
  replace(id: string): void {
    const part = this.part(id);
    this.broken.delete(id);
    this.heat.delete(id);
    this.memories.delete(id);
    this.stress.delete(id);
    for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = false;
    this.drive();
    this.settle();
  }

  /** One time step. An overload of twice the rating breaks a part after one second, more is quicker. */
  step(seconds: number): void {
    this.time += seconds;
    this.drive();
    const solution = this.solver.solve(seconds);
    this.record(solution.volts);
    let changed = false;
    for (const part of this.compiled.modules) {
      const type = CATALOG[part.type];
      // an instant without a solution says nothing about what a part has to stand
      if (!solution.converged || this.broken.has(part.id)) continue;
      const reading = readingOf(part.nets, part.first, part.count, solution);
      type.advance?.(reading, part.settings, this.memory(part.id), seconds);
      if (!type.loads) continue;
      const loads = type.loads(reading, part.settings);
      const worst = loads.reduce((a, b) => (b.ratio > a.ratio ? b : a));
      const before = this.heat.get(part.id) ?? 0;
      const heat = worst.ratio > 1 ? before + (worst.ratio - 1) * seconds : Math.max(0, before - seconds / COOLING);
      this.heat.set(part.id, Math.min(1, heat));
      if (worst.ratio > 1) this.stress.set(part.id, worst);
      else if (heat === 0) this.stress.delete(part.id);
      if (heat >= 1) {
        this.broken.set(part.id, worst.what);
        for (let i = 0; i < part.count; i++) this.compiled.netlist.elements[part.first + i].broken = true;
        changed = true;
      }
    }
    for (const part of this.compiled.modules) {
      if (part.type === "led") {
        const sum = this.sums.get(part.id) ?? { amps: 0, steps: 0 };
        this.sums.set(part.id, { amps: sum.amps + solution.currents[part.first], steps: sum.steps + 1 });
      }
      if (part.type === "display") {
        // the last entry counts the steps
        const sums = this.glows.get(part.id) ?? new Array<number>(part.count + 1).fill(0);
        for (let i = 0; i < part.count; i++) sums[i] += solution.currents[part.first + i];
        sums[part.count]++;
        this.glows.set(part.id, sums);
      }
    }
    for (const element of this.compiled.netlist.elements) {
      if (element.kind === "capacitor") element.volts = element.broken ? 0 : solution.volts[element.a] - solution.volts[element.b];
    }
    this.feed();
    if (changed) this.solver.solve();
    this.react(true);
  }

  private record(volts: Float64Array): void {
    for (const part of this.compiled.modules) {
      if (part.type !== "scope") continue;
      const timebase = Number(part.settings.timebase);
      const interval = (10 * timebase) / POINTS;
      const record = this.records.get(part.id) ?? { timebase, next: this.time, a: [], b: [] };
      this.records.set(part.id, record);
      const [a, b, gnd] = part.nets;
      // a long step stands for several points
      for (; this.time >= record.next - interval / 1000; record.next += interval) {
        record.a.push(volts[a] - volts[gnd]);
        record.b.push(volts[b] - volts[gnd]);
      }
      const spare = record.a.length - 2 * POINTS;
      if (spare > 0) {
        record.a.splice(0, spare);
        record.b.splice(0, spare);
      }
    }
  }

  /** The highest frequency of a generator that is on, 0 without one. */
  frequency(): number {
    return Math.max(0, ...this.compiled.modules.filter((m) => m.type === "generator" && m.settings.on).map((m) => Number(m.settings.hz)));
  }

  state(): State {
    const { solution, netlist } = this.solver;
    const modules: Record<string, ModuleState> = {};
    const warnings: string[] = [];
    for (const part of this.compiled.modules) {
      const reading = readingOf(part.nets, part.first, part.count, solution);
      const current = reading.currents[0] ?? 0;
      const sum = this.sums.get(part.id);
      const record = this.records.get(part.id);
      this.sums.delete(part.id);
      const glow = this.glows.get(part.id);
      this.glows.delete(part.id);
      const type = CATALOG[part.type];
      const broken = this.broken.has(part.id);
      const outward = type.report?.(this.memory(part.id), part.settings);
      if (outward && broken) Object.assign(outward, { glow: 0, sound: undefined, speed: 0 });
      const heat = this.heat.get(part.id) ?? 0;
      // a part that is hardly warm yet is not worth a warning, it may only have been switched on
      const overload = !broken && heat > 0.02 ? this.stress.get(part.id) : undefined;
      if (overload) warnings.push(`${part.id} is overloaded (${overload.what}, ${Math.round(overload.ratio * 100)} %) and gets hot`);
      modules[part.id] = {
        ...outward,
        ...(overload ? { overload } : {}),
        ...(sum ? { average: sum.amps / sum.steps } : {}),
        ...(record ? { trace: screen(record) } : {}),
        ...(part.type === "display" ? { glows: glow ? glow.slice(0, -1).map((a) => a / glow[part.count]) : reading.currents } : {}),
        volts: reading.volts,
        current,
        heat,
        broken: this.broken.get(part.id),
        limited: !!solution.limited[part.first] && netlist.elements[part.first]?.kind === "source",
      };
      const source = netlist.elements[part.first];
      // the current of a motor is the one that flows into it
      if (part.type === "motor") modules[part.id].current = -current;
      if (part.type !== "supply" || source.kind !== "source" || source.volts === 0) continue;
      const short = source.plus === source.minus || current > SHORT_AMPS;
      const limited = modules[part.id].limited;
      if (short || (limited && Math.abs(reading.volts[0] - reading.volts[1]) < 0.5)) warnings.push(`Short circuit at ${part.id}`);
      else if (limited) warnings.push(`${part.id} limits the current`);
      else if (Math.abs(current) < OPEN_AMPS) warnings.push(`Open circuit: no current from ${part.id}`);
    }
    for (const [id, what] of this.broken) warnings.push(`${id} burnt out (${what})`);
    return { time: this.time, converged: solution.converged, modules, warnings, wires: this.wireCurrents() };
  }
}
