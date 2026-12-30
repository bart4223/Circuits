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
}

export interface BoardWire {
  from: string;
  to: string;
  color: number;
}

/** Everything that is on the board. It is never changed, every edit makes a new one. */
export interface Board {
  modules: BoardModule[];
  wires: BoardWire[];
}

export const EMPTY: Board = { modules: [], wires: [] };
export const WIRE_COLORS = ["red", "blue", "yellow", "green", "orange", "violet", "black", "white"];
const PREFIX: Record<string, string> = { resistor: "r", led: "d", supply: "psu", ground: "gnd" };

export const circuitOf = (board: Board): Circuit => ({
  modules: board.modules,
  wires: board.wires.map((w) => [w.from, w.to]),
});

export function sizeOf(module: BoardModule): { width: number; height: number } {
  const { width, height } = CATALOG[module.type];
  return module.rotation % 2 ? { width: height, height: width } : { width, height };
}

/** Position of a pin on the board, in grid units. */
export function pinPosition(module: BoardModule, name: string): { x: number; y: number } {
  const type = CATALOG[module.type];
  const pin = type.pins.find((p) => p.name === name);
  if (!pin) throw new Error(`${module.id} has no pin ${name}`);
  const { width: w, height: h } = type;
  const [x, y] = [
    [pin.x, pin.y],
    [h - pin.y, pin.x],
    [w - pin.x, h - pin.y],
    [pin.y, w - pin.x],
  ][module.rotation];
  return { x: module.x + x, y: module.y + y };
}

export function findPin(board: Board, pin: string): { x: number; y: number } {
  const [id, name] = pin.split(".");
  const module = board.modules.find((m) => m.id === id);
  if (!module) throw new Error(`unknown module ${id}`);
  return pinPosition(module, name);
}

/** Two modules may touch only with a gap of one unit, so that their pins stay apart. */
export function isFree(board: Board, module: BoardModule): boolean {
  const a = sizeOf(module);
  return board.modules.every((other) => {
    if (other.id === module.id) return true;
    const b = sizeOf(other);
    return module.x >= other.x + b.width + 1 || other.x >= module.x + a.width + 1 ||
      module.y >= other.y + b.height + 1 || other.y >= module.y + a.height + 1;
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

/** Returns the unchanged board if there is no room. */
export function moveModule(board: Board, id: string, x: number, y: number): Board {
  const module = board.modules.find((m) => m.id === id);
  if (!module || (module.x === x && module.y === y)) return board;
  return isFree(board, { ...module, x, y }) ? change(board, id, (m) => ({ ...m, x, y })) : board;
}

/** Turns a module a quarter clockwise around its middle, and moves it if it no longer fits. */
export function rotateModule(board: Board, id: string): Board {
  return change(board, id, (module) => {
    const before = sizeOf(module);
    const turned = { ...module, rotation: ((module.rotation + 1) % 4) as Rotation };
    const after = sizeOf(turned);
    turned.x += Math.trunc((before.width - after.width) / 2);
    turned.y += Math.trunc((before.height - after.height) / 2);
    return freeSpot(board, turned);
  });
}

export const removeModule = (board: Board, id: string): Board => ({
  modules: board.modules.filter((m) => m.id !== id),
  wires: board.wires.filter((w) => w.from.split(".")[0] !== id && w.to.split(".")[0] !== id),
});

export const setSetting = (board: Board, id: string, key: string, value: number | boolean): Board =>
  change(board, id, (m) => ({ ...m, settings: { ...m.settings, [key]: value } }));

/** Red from the plus pole, blue to the minus pole or ground, otherwise the colours take turns. */
function colorFor(board: Board, from: string, to: string): number {
  const pins = [from, to];
  if (pins.some((p) => p.startsWith("psu") && p.endsWith(".plus"))) return 0;
  if (pins.some((p) => p.endsWith(".minus") || p.endsWith(".gnd"))) return 1;
  return 2 + (board.wires.length % 4);
}

export function connect(board: Board, from: string, to: string): Board {
  findPin(board, from);
  findPin(board, to);
  const same = (w: BoardWire) => (w.from === from && w.to === to) || (w.from === to && w.to === from);
  if (from === to || board.wires.some(same)) return board;
  return { ...board, wires: [...board.wires, { from, to, color: colorFor(board, from, to) }] };
}

export const removeWire = (board: Board, index: number): Board => ({
  ...board,
  wires: board.wires.filter((_, i) => i !== index),
});

export const colorWire = (board: Board, index: number, color: number): Board => ({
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
