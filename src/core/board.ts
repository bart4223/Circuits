import { CATALOG } from "./catalog.ts";
import type { Settings } from "./module.ts";
import type { Circuit, Part } from "./netlist.ts";

/** Quarter turns clockwise. */
export type Rotation = 0 | 1 | 2 | 3;

export interface BoardModule extends Part {
  /** Top left corner in grid units. */
  x: number;
  y: number;
  rotation: Rotation;
  settings: Settings;
  /** A name of its own, shown instead of the id. */
  label?: string;
}

export const LABEL_LENGTH = 24;

export interface BoardWire {
  from: string;
  to: string;
  /** A place in WIRE_COLORS, or a colour of its own like #ff8800. */
  color: number | string;
  /** Where its middle lies, in grid units from halfway between its ends. Without it the wire hangs. */
  bend?: Bend;
  /** Thickness in pixels at zoom 1, only kept if it is not the usual one. */
  width?: number;
}

export const WIRE_WIDTH = 5;
export const WIRE_WIDTHS: [number, number] = [3, 12];

export type Bend = [number, number];

/** Everything that is on the board. It is never changed, every edit makes a new one. */
export interface Board {
  modules: BoardModule[];
  wires: BoardWire[];
}

export const EMPTY: Board = { modules: [], wires: [] };
export const WIRE_COLORS = ["red", "blue", "yellow", "green", "orange", "violet", "black", "white"];
export const colorName = (color: number | string): string => (typeof color === "number" ? WIRE_COLORS[color] : color);
const PREFIX: Record<string, string> = { timer: "u", gate: "u", inverter: "u", opamp: "u", ring: "u", counter: "u", display: "seg", analog: "u", shift: "u", bar8: "bar", bar10: "bar", ldr: "ldr", diode: "di", npn: "q", pnp: "q", capacitor: "c", switch: "s", dip4: "dip", dip8: "dip", button: "btn", generator: "gen", scope: "osc", resistor: "r", pot: "p", led: "d", supply: "psu", ground: "gnd", breadboard: "bb", battery: "bat", meter: "dmm", lamp: "la", buzzer: "bz", motor: "m", speaker: "sp", amp: "u" };

export const circuitOf = (board: Board): Circuit => ({
  modules: board.modules,
  wires: [...board.wires.map((w): [string, string] => [w.from, w.to]), ...plugs(board)],
});

export function sizeOf(module: BoardModule): { width: number; height: number } {
  const { width, height } = CATALOG[module.type];
  const k = scaleOf(module);
  return module.rotation % 2 ? { width: height * k, height: width * k } : { width: width * k, height: height * k };
}

/** How much larger than usual a module is drawn; only instruments and the motor have this setting. */
export const scaleOf = (module: BoardModule): number => Number(module.settings.size ?? 1);

/** Position of a pin on the board, in grid units. */
export function pinPosition(module: BoardModule, name: string): { x: number; y: number } {
  const type = CATALOG[module.type];
  const index = type.pins.findIndex((p) => p.name === name);
  if (index < 0) throw new Error(`${module.id} has no pin ${name}`);
  const k = scaleOf(module);
  // a scope arranges its three sockets itself, it stands upright
  const own = type.arrange?.(module.settings)[index];
  if (own) return { x: module.x + own.x * k, y: module.y + own.y * k };
  // the two sockets of an instrument can trade places
  const pin = type.pins[module.settings.swapped ? 1 - index : index];
  const { width: w, height: h } = type;
  const [x, y] = [
    // a supply can have its sockets on the left side
    [module.settings.left ? w - pin.x : pin.x, pin.y],
    [h - pin.y, pin.x],
    [w - pin.x, h - pin.y],
    [pin.y, w - pin.x],
  ][module.rotation];
  return { x: module.x + x * k, y: module.y + y * k };
}

export function findPin(board: Board, pin: string): { x: number; y: number } {
  const [id, name] = pin.split(".");
  const module = board.modules.find((m) => m.id === id);
  if (!module) throw new Error(`unknown module ${id}`);
  return pinPosition(module, name);
}

const holeMaps = new Map<string, Map<string, string>>();

/** Name of the hole of a breadboard at a place of the board. Breadboards cannot be turned. */
function holeAt(breadboard: BoardModule, x: number, y: number): string | undefined {
  const type = CATALOG[breadboard.type];
  let map = holeMaps.get(type.type);
  if (!map) holeMaps.set(type.type, (map = new Map(type.pins.map((p) => [`${p.x},${p.y}`, p.name]))));
  return map.get(`${x - breadboard.x},${y - breadboard.y}`);
}

const pinsOf = (module: BoardModule) => CATALOG[module.type].pins.map((p) => ({ name: p.name, ...pinPosition(module, p.name) }));

/** True if every leg of the part sits in a hole of this breadboard. */
export function isSeated(part: BoardModule, breadboard: BoardModule): boolean {
  return !!CATALOG[part.type].pluggable && !!CATALOG[breadboard.type].holes &&
    pinsOf(part).every((pin) => holeAt(breadboard, pin.x, pin.y) !== undefined);
}

/** The breadboard a part is plugged into. */
export const breadboardOf = (board: Board, part: BoardModule): BoardModule | undefined =>
  CATALOG[part.type].pluggable ? board.modules.find((m) => isSeated(part, m)) : undefined;

/** The connections that plugging makes: a leg and the hole it sits in. */
export function plugs(board: Board): [string, string][] {
  return board.modules.flatMap((part) => {
    const base = breadboardOf(board, part);
    if (!base) return [];
    return pinsOf(part).map((pin): [string, string] => [`${part.id}.${pin.name}`, `${base.id}.${holeAt(base, pin.x, pin.y)}`]);
  });
}

/** The places a plugged part takes: its legs, everything between the first two, and any further leg. */
function covered(part: BoardModule): string[] {
  const pins = pinsOf(part);
  const [a, b = a, ...more] = pins;
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  const between = Array.from({ length: steps + 1 }, (_, i) =>
    `${a.x + Math.sign(b.x - a.x) * i},${a.y + Math.sign(b.y - a.y) * i}`);
  return [...between, ...more.map((pin) => `${pin.x},${pin.y}`)];
}

function apart(a: BoardModule, b: BoardModule): boolean {
  const s = sizeOf(a);
  const t = sizeOf(b);
  return a.x >= b.x + t.width + 1 || b.x >= a.x + s.width + 1 || a.y >= b.y + t.height + 1 || b.y >= a.y + s.height + 1;
}

/**
 * Modules may touch only with a gap of one unit, so that their pins stay apart. Plugged parts are the
 * exception: they sit on their breadboard, and may be close to each other as long as they do not cross.
 */
export function isFree(board: Board, module: BoardModule): boolean {
  const base = breadboardOf(board, module);
  return board.modules.every((other) => {
    if (other.id === module.id || isSeated(module, other) || isSeated(other, module)) return true;
    const onBoard = base && (breadboardOf(board, other) ?? (CATALOG[module.type].holes ? undefined : null));
    if (onBoard) {
      const taken = new Set(covered(other));
      return covered(module).every((place) => !taken.has(place));
    }
    return apart(module, other);
  });
}

/** The free place closest to the wished one. */
export function freeSpot(board: Board, module: BoardModule): BoardModule {
  for (let radius = 0; ; radius++) {
    let best: BoardModule | undefined;
    let distance = Infinity;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const candidate = { ...module, x: module.x + dx, y: module.y + dy };
        if (dx * dx + dy * dy < distance && isFree(board, candidate)) {
          best = candidate;
          distance = dx * dx + dy * dy;
        }
      }
    }
    if (best) return best;
  }
}

export function nextId(board: Board, type: string): string {
  let number = 1;
  while (board.modules.some((m) => m.id === PREFIX[type] + number)) number++;
  return PREFIX[type] + number;
}

/** Adds a new module as close to x, y as there is room. */
export function addModule(board: Board, type: string, x: number, y: number): { board: Board; id: string } {
  const id = nextId(board, type);
  const module = freeSpot(board, { id, type, x, y, rotation: 0, settings: { ...CATALOG[type].settings } });
  return { board: { ...board, modules: [...board.modules, module] }, id };
}

const change = (board: Board, id: string, edit: (module: BoardModule) => BoardModule): Board => ({
  ...board,
  modules: board.modules.map((m) => (m.id === id ? edit(m) : m)),
});

/** The parts that move along with a module: what is plugged into a breadboard. */
export const riders = (board: Board, id: string): BoardModule[] => {
  const base = board.modules.find((m) => m.id === id);
  return base ? board.modules.filter((m) => isSeated(m, base)) : [];
};

/** Moves a module, a breadboard with all that is plugged into it. Returns the unchanged board if there is no room. */
export function moveModule(board: Board, id: string, x: number, y: number): Board {
  const module = board.modules.find((m) => m.id === id);
  if (!module || (module.x === x && module.y === y)) return board;
  const moving = new Set([id, ...riders(board, id).map((m) => m.id)]);
  const next: Board = {
    ...board,
    modules: board.modules.map((m) => (moving.has(m.id) ? { ...m, x: m.x + x - module.x, y: m.y + y - module.y } : m)),
  };
  return next.modules.every((m) => !moving.has(m.id) || isFree(next, m)) ? next : board;
}

/** Turns a module a quarter clockwise around its middle, and moves it if it no longer fits. */
export function rotateModule(board: Board, id: string): Board {
  if (board.modules.some((m) => m.id === id && (CATALOG[m.type].holes || CATALOG[m.type].upright))) return board;
  return change(board, id, (module) => {
    const before = sizeOf(module);
    const turned = { ...module, rotation: ((module.rotation + 1) % 4) as Rotation };
    const after = sizeOf(turned);
    turned.x += Math.trunc((before.width - after.width) / 2);
    turned.y += Math.trunc((before.height - after.height) / 2);
    return freeSpot(board, turned);
  });
}

/**
 * Makes an instrument larger or smaller. One corner stays where it is, the first with which it fits;
 * if it fits with none, it moves to the closest free place.
 */
export function resizeModule(board: Board, id: string, size: number): Board {
  return change(board, id, (module) => {
    if (!("size" in CATALOG[module.type].settings) || scaleOf(module) === size) return module;
    const before = sizeOf(module);
    const sized = { ...module, settings: { ...module.settings, size } };
    const after = sizeOf(sized);
    const left = Math.round(module.x + before.width - after.width);
    const up = Math.round(module.y + before.height - after.height);
    const corners = [[module.x, module.y], [module.x, up], [left, module.y], [left, up]];
    return corners.map(([x, y]) => ({ ...sized, x, y })).find((m) => isFree(board, m)) ?? freeSpot(board, sized);
  });
}

export const removeModule = (board: Board, id: string): Board => ({
  modules: board.modules.filter((m) => m.id !== id),
  wires: board.wires.filter((w) => w.from.split(".")[0] !== id && w.to.split(".")[0] !== id),
});

export const setSetting = (board: Board, id: string, key: string, value: number | boolean | string): Board =>
  change(board, id, (m) => ({ ...m, settings: { ...m.settings, [key]: value } }));

/** An empty name takes the label away. */
export const setLabel = (board: Board, id: string, label: string): Board =>
  change(board, id, ({ label: _old, ...module }) => {
    const text = label.trim().slice(0, LABEL_LENGTH);
    return text ? { ...module, label: text } : module;
  });

/** Red from the plus pole, blue to the minus pole or ground, otherwise the colours take turns. */
function colorFor(board: Board, from: string, to: string): number {
  const pins = [from, to];
  if (pins.some((p) => /^osc\d*\.ch1$/.test(p))) return WIRE_COLORS.indexOf("yellow");
  if (pins.some((p) => /^osc\d*\.ch2$/.test(p))) return WIRE_COLORS.indexOf("green");
  if (pins.some((p) => /^osc\d*\.gnd$/.test(p))) return WIRE_COLORS.indexOf("black");
  if (pins.some((p) => /^gen\d*\.out$/.test(p))) return 0;
  if (pins.some((p) => /^dmm\d*\.com$/.test(p))) return WIRE_COLORS.indexOf("black");
  if (pins.some((p) => /^dmm\d*\.v$/.test(p))) return 0;
  if (pins.some((p) => ((p.startsWith("psu") || p.startsWith("bat")) && p.endsWith(".plus")) || /\.[tb]p\d+$/.test(p))) return 0;
  if (pins.some((p) => p.endsWith(".minus") || p.endsWith(".gnd") || /\.[tb]n\d+$/.test(p))) return 1;
  return 2 + (board.wires.length % 4);
}

export function connect(board: Board, from: string, to: string): Board {
  findPin(board, from);
  findPin(board, to);
  const same = (w: BoardWire) => (w.from === from && w.to === to) || (w.from === to && w.to === from);
  if (from === to || board.wires.some(same)) return board;
  return { ...board, wires: [...board.wires, { from, to, color: colorFor(board, from, to) }] };
}

/** Plugs one end of a wire into another pin, the colour stays. Unchanged if that would connect nothing new. */
export function moveWire(board: Board, index: number, end: "from" | "to", pin: string): Board {
  const wire = board.wires[index];
  if (!wire) return board;
  findPin(board, pin);
  const next = { ...wire, [end]: pin };
  const double = board.wires.some((w) => (w.from === next.from && w.to === next.to) || (w.from === next.to && w.to === next.from));
  if (next.from === next.to || double) return board;
  return { ...board, wires: board.wires.map((w, i) => (i === index ? next : w)) };
}

/** Without a bend the wire hangs again. */
const shaped = ({ bend: _old, ...wire }: BoardWire, bend?: Bend): BoardWire => (bend ? { ...wire, bend } : wire);

export const bendWire = (board: Board, index: number, bend?: Bend): Board => ({
  ...board,
  wires: board.wires.map((w, i) => (i === index ? shaped(w, bend) : w)),
});

const sized = ({ width: _old, ...wire }: BoardWire, width?: number): BoardWire =>
  (width === undefined || width === WIRE_WIDTH ? wire : { ...wire, width });

export const sizeWire = (board: Board, index: number, width?: number): Board => ({
  ...board,
  wires: board.wires.map((w, i) => (i === index ? sized(w, width) : w)),
});

/** Gives every wire the shape and thickness of one of them, not its colour. */
export function styleAll(board: Board, index: number): Board {
  const { bend, width } = board.wires[index];
  return { ...board, wires: board.wires.map((w) => sized(shaped(w, bend), width)) };
}

export const removeWire = (board: Board, index: number): Board => ({
  ...board,
  wires: board.wires.filter((_, i) => i !== index),
});

export const colorWire = (board: Board, index: number, color: number | string): Board => ({
  ...board,
  wires: board.wires.map((w, i) => (i === index ? { ...w, color } : w)),
});

/** What is on the board at the start: supply, resistor, LED and ground, wired up. */
export function firstBoard(): Board {
  const at = (id: string, type: string, x: number, y: number): BoardModule =>
    ({ id, type, x, y, rotation: 0, settings: { ...CATALOG[type].settings } });
  let board: Board = {
    modules: [at("psu1", "supply", 2, 3), at("r1", "resistor", 12, 4), at("d1", "led", 21, 4), at("gnd1", "ground", 11, 12)],
    wires: [],
  };
  for (const [from, to] of [["psu1.plus", "r1.a"], ["r1.b", "d1.anode"], ["d1.cathode", "psu1.minus"], ["psu1.minus", "gnd1.gnd"]]) {
    board = connect(board, from, to);
  }
  return board;
}
