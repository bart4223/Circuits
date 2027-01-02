import { CATALOG } from "./catalog.ts";
import { compile, type Circuit, type Placed } from "./netlist.ts";

/**
 * Lays out a circuit as a schematic: every net is a horizontal line, the plus side above and 0 V below,
 * every part stands in its own column between the lines it connects.
 */
export interface Symbol {
  id: string;
  type: string;
  x: number;
  y: number;
  /** The first pin (anode, plus, collector) is at the bottom. */
  flipped: boolean;
  /** Which contact of a DIP switch it is, from 1. */
  position?: number;
}

/** A chip is a box, its wired pins leave it upwards or downwards. */
export interface Block {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  pins: { name: string; x: number; up: boolean }[];
}
export const BLOCK_PIN = 34;
export const BLOCK_HALF = 30;

/** A name at a net: ground or a channel of a scope. */
export interface Tag {
  id: string;
  pin: string;
  x: number;
  y: number;
}

export interface Diagram {
  width: number;
  height: number;
  symbols: Symbol[];
  blocks: Block[];
  tags: Tag[];
  /** Each line as x1, y1, x2, y2. */
  lines: [number, number, number, number][];
  dots: [number, number][];
}

export const COLUMN = 72;
export const ROW = 64;
/** How much wider the gap is that the chips stand in. */
const BLOCK_ROOM = 2 * BLOCK_HALF + 40 - ROW;
/** Half the height of a symbol, its leads end here. */
export const HALF = 16;
/** How far left of its column the base of a transistor and the wiper of a potentiometer come in. */
export const SIDE = 22;

/** The pins of a part with three of them as top, bottom and side, by their position in the list of the module type. */
const SHAPES: Record<string, { ends: [number, number]; side?: number }> = {
  npn: { ends: [0, 1], side: 2 },
  pnp: { ends: [0, 1], side: 2 },
  pot: { ends: [0, 1], side: 2 },
};
const TAGGED: Record<string, string[]> = { ground: ["GND"], scope: ["CH1", "CH2", "GND"] };
const SOURCES = ["supply", "battery", "generator"];

export function schematic(circuit: Circuit): Diagram {
  const { modules } = compile(circuit);
  // a DIP switch is drawn as single switches, those with both ends wired, or all if none is
  const joined = new Map<number, number>();
  for (const module of modules) {
    if (module.type !== "breadboard") for (const net of new Set(module.nets)) joined.set(net, (joined.get(net) ?? 0) + 1);
  }
  const single = (module: Placed): (Placed & { position?: number })[] => {
    const count = CATALOG[module.type].contacts;
    if (!count) return [module];
    const all = Array.from({ length: count }, (_, i) => ({ ...module, type: "switch", position: i + 1, nets: [module.nets[i], module.nets[count + i]] }));
    const wired = all.filter((contact) => contact.nets.every((net) => joined.get(net)! > 1));
    return wired.length ? wired : all;
  };
  const parts = modules.filter((m) => m.type !== "breadboard" && !TAGGED[m.type]).flatMap(single);
  const tagged = modules.filter((m) => TAGGED[m.type]);
  const isChip = (part: Placed) => !!(CATALOG[part.type].chip || CATALOG[part.type].segments);
  // only pins that lead somewhere are drawn
  const uses = new Map<number, number>();
  for (const module of [...parts, ...tagged]) {
    for (const net of new Set(module.nets)) uses.set(net, (uses.get(net) ?? 0) + 1);
  }
  const shape = (part: Placed) => {
    // a potentiometer lists its wiper in the middle
    if (part.type === "pot") return { ends: [part.nets[0], part.nets[2]], side: part.nets[1] };
    const { ends, side } = SHAPES[part.type] ?? { ends: [0, 1] };
    return { ends: ends.map((i) => part.nets[i]), side: side === undefined ? undefined : part.nets[side] };
  };

  // how high a net stands: by its distance from the plus side and from 0 V
  const plus = new Set(parts.filter((p) => SOURCES.includes(p.type)).map((p) => p.nets[0]));
  plus.delete(0);
  const distances = (from: Iterable<number>, avoid: Set<number>) => {
    const found = new Map<number, number>([...from].map((net) => [net, 0]));
    const queue = [...found.keys()];
    for (const net of queue) {
      for (const part of parts) {
        // a chip does not say anything about how high its pins are
        if (SOURCES.includes(part.type) || isChip(part)) continue;
        const own = part.nets;
        if (!own.includes(net)) continue;
        for (const other of own) {
          if (found.has(other) || avoid.has(other)) continue;
          found.set(other, found.get(net)! + 1);
          queue.push(other);
        }
      }
    }
    return found;
  };
  const above = distances(plus, new Set([0]));
  const below = distances([0], plus);
  const height = (net: number): number => {
    if (plus.has(net)) return 0;
    if (net === 0) return 1;
    const a = above.get(net);
    const b = below.get(net);
    if (a !== undefined && b !== undefined) return a / (a + b);
    return 0.5;
  };

  // columns: from the sources along the parts that hang together
  const rails = new Set([0, ...plus]);
  const order: typeof parts = [];
  const seen = new Set<(typeof parts)[number]>();
  const visit = (part: (typeof parts)[number]) => {
    if (seen.has(part)) return;
    seen.add(part);
    order.push(part);
    for (const net of [...part.nets].sort((a, b) => height(b) - height(a))) {
      if (rails.has(net)) continue;
      for (const next of parts) if (next.nets.includes(net)) visit(next);
    }
  };
  for (const part of parts) if (SOURCES.includes(part.type)) visit(part);
  for (const net of plus) for (const part of parts) if (part.nets.includes(net)) visit(part);
  parts.forEach(visit);

  // where each net is needed, from left to right
  const reach = new Map<number, number[]>();
  const need = (net: number, x: number) => reach.set(net, [...(reach.get(net) ?? []), x]);
  let right = SIDE;
  const columns: { part: (typeof parts)[number]; x: number; ends: number[]; side?: number }[] = [];
  const chips: { part: Placed; x: number; width: number; pins: { name: string; x: number; net: number }[] }[] = [];
  for (const part of order) {
    if (isChip(part)) {
      const seen = new Set<string>();
      const wired = CATALOG[part.type].pins.flatMap(({ name }, i) => {
        const net = part.nets[i];
        // the two cathodes of a display are one
        const key = part.type === "display" && name.startsWith("k") ? "k" : name;
        if (seen.has(key) || ((uses.get(net) ?? 0) < 2 && part.nets.filter((n) => n === net).length < 2)) return [];
        seen.add(key);
        return [{ name: CATALOG[part.type].chip?.pins[i].print ?? CATALOG[part.type].pins[i].name, net }];
      });
      // wide enough for the name in the box, even with few pins wired
      const width = Math.max(3, wired.length) * BLOCK_PIN + 16;
      const pins = wired.map((pin, i) => ({ ...pin, x: right + 8 + BLOCK_PIN * (i + 0.5) }));
      pins.forEach((pin) => need(pin.net, pin.x));
      chips.push({ part, x: right, width, pins });
      right += width + 28;
    } else {
      const x = right + 14;
      const { ends, side } = shape(part);
      ends.forEach((net) => need(net, x));
      if (side !== undefined) need(side, x - SIDE);
      columns.push({ part, x, ends, side });
      right += COLUMN;
    }
  }
  const tags: (Tag & { net: number })[] = [];
  for (const module of tagged) {
    TAGGED[module.type].forEach((pin, i) => {
      const net = module.nets[i];
      // at the end of its line, or in a column of its own if nothing else is there
      const at = reach.get(net);
      let x = at ? Math.max(...at, ...tags.filter((t) => t.net === net).map((t) => t.x)) + 24 : right;
      if (!at) right += 40;
      tags.push({ id: module.id, pin, net, x, y: 0 });
    });
  }
  for (const tag of tags) need(tag.net, tag.x);

  // rows: from high to low, nets of the same height share one if their lines stay apart
  const rows: { height: number; used: [number, number][] }[] = [];
  const rowOf = new Map<number, number>();
  const nets = [...reach.keys()].sort((a, b) => height(a) - height(b) || Math.min(...reach.get(a)!) - Math.min(...reach.get(b)!));
  for (const net of nets) {
    const from = Math.min(...reach.get(net)!);
    const to = Math.max(...reach.get(net)!);
    let row = rows.findIndex((r) => r.height === height(net) && r.used.every(([a, b]) => to < a - 24 || from > b + 24));
    if (row < 0) row = rows.push({ height: height(net), used: [] }) - 1;
    rows[row].used.push([from, to]);
    rowOf.set(net, row);
  }
  // a chip stands in a gap between two lines, in the middle of the drawing; that gap is made higher
  const gapRow = Math.max(0, Math.floor((rows.length - 1) / 2));
  const room = chips.length ? BLOCK_ROOM : 0;
  const rowY = (row: number) => 16 + row * ROW + (row > gapRow ? room : 0);
  const y = (net: number) => rowY(rowOf.get(net)!);

  const lines: Diagram["lines"] = [];
  const dots: Diagram["dots"] = [];
  for (const [net, xs] of reach) {
    const from = Math.min(...xs);
    const to = Math.max(...xs);
    if (to > from) lines.push([from, y(net), to, y(net)]);
    for (const x of new Set(xs)) if (x > from && x < to) dots.push([x, y(net)]);
  }

  let bottom = rowY(Math.max(0, rows.length - 1));
  const symbols = columns.map(({ part, x, ends, side }): Symbol => {
    const [first, second] = ends.map(y);
    // a PNP has its emitter on top
    const flipped = first === second ? false : first > second;
    const top = Math.min(first, second);
    const low = Math.max(first, second);
    // always in the first gap below the upper line, so that it never sits on one
    const middle = top + ROW / 2;
    lines.push([x, top, x, middle - HALF]);
    if (low > top) lines.push([x, middle + HALF, x, low]);
    else {
      // both ends on the same net: the lower lead comes back up
      lines.push([x, middle + HALF, x, middle + HALF + 6], [x, middle + HALF + 6, x - 14, middle + HALF + 6], [x - 14, middle + HALF + 6, x - 14, top]);
    }
    if (side !== undefined) lines.push([x - 14, middle, x - SIDE, middle], [x - SIDE, middle, x - SIDE, y(side)]);
    bottom = Math.max(bottom, middle + HALF + 8);
    return { id: part.id, type: part.type, x, y: middle, flipped, ...(part.position && { position: part.position }) };
  });

  const middleGap = rowY(gapRow) + (ROW + room) / 2;
  const blocks = chips.map(({ part, x, width, pins }): Block => ({
    id: part.id,
    type: part.type,
    x,
    y: middleGap,
    width,
    pins: pins.map((pin) => {
      const up = y(pin.net) < middleGap;
      lines.push([pin.x, middleGap + (up ? -BLOCK_HALF : BLOCK_HALF), pin.x, y(pin.net)]);
      return { name: pin.name, x: pin.x, up };
    }),
  }));
  if (blocks.length) bottom = Math.max(bottom, middleGap + BLOCK_HALF + 16);

  return {
    width: Math.max(right, ...tags.map((t) => t.x + 28), 0) + 24,
    height: bottom + 20,
    symbols,
    blocks,
    tags: tags.map(({ net, ...tag }) => ({ ...tag, y: y(net) })),
    lines,
    dots,
  };
}
