import { pinPosition, sizeOf, type BoardModule } from "../core/board.ts";
import { CATALOG, CELLS, COLUMNS, ROWS, type Cell } from "../core/catalog.ts";
import { colorRings } from "../core/colorcode.ts";

/** Pixels per grid unit at zoom 1. */
export const UNIT = 20;

export const NAMES: Record<string, string> = { resistor: "Resistor", pot: "Potentiometer", led: "LED", supply: "Supply", battery: "Battery", meter: "Multimeter", ground: "Ground", breadboard: "Breadboard" };

export const formatOhms = (value: number) =>
  value >= 1e6 ? `${value / 1e6} MΩ` : value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`;

/** Names come from the user or a file and go into markup. */
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** Schematic symbols, drawn in a box of 32 × 20. */
const SYMBOLS: Record<string, string> = {
  resistor: "M0 10 H6 M26 10 H32 M6 5 H26 V15 H6 Z",
  pot: "M0 12 H6 M26 12 H32 M6 7 H26 V17 H6 Z M9 22 L23 2 M17 3 L23 2 L23 8",
  led: "M0 12 H10 M20 12 H32 M10 6 V18 L20 12 Z M20 6 V18 M18 5 L23 0 M23 8 L28 3",
  supply: "M0 10 H12 M20 10 H32 M12 1 V19 M20 5 V15",
  battery: "M0 10 H8 M24 10 H32 M8 2 V18 M13 6 V14 M19 2 V18 M24 6 V14",
  meter: "M0 10 H7 M25 10 H32 M7 10 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M12 14 L20 6",
  ground: "M16 0 V8 M6 8 H26 M10 13 H22 M14 18 H18",
};

/** How a knob turns a setting: from 0 at its left stop to 1 at its right one. */
export const KNOBS = {
  position: { toTurn: (v: number) => v / 100, fromTurn: (t: number) => Math.round(t * 100) },
  volts: { toTurn: (v: number) => v / 30, fromTurn: (t: number) => Math.round(t * 300) / 10 },
  // from 5 mA to 3 A, with fine steps where the values are small
  limit: {
    toTurn: (v: number) => Math.max(0, Math.log(v / 0.005) / Math.log(600)),
    fromTurn: (t: number) => Number((0.005 * 600 ** t).toPrecision(2)),
  },
};
export type Knob = keyof typeof KNOBS;

/** The knob turns through three quarters of a circle. */
export const knobAngle = (key: Knob, value: number) => Math.min(1, KNOBS[key].toTurn(value)) * 270 - 135;

function knob(key: Knob, value: number, x: number, y: number): string {
  return `<g class="knob" data-knob="${key}" data-center="${x} ${y}" transform="rotate(${knobAngle(key, value)} ${x} ${y})">
    <circle cx="${x}" cy="${y}" r="11"/><path d="M${x} ${y - 9} v6"/><title>Turn</title></g>`;
}

/** The drawing of a module without rotation, with its top left corner at 0, 0. */
function artwork(module: BoardModule): string {
  if (module.type === "resistor") {
    const rings = colorRings(Number(module.settings.ohms))
      .map((color, i) => `<rect class="ring ${color}" x="${[24, 33, 42, 54][i]}" y="9" width="5" height="22"/>`)
      .join("");
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><rect class="resistor" x="14" y="9" width="52" height="22" rx="8"/>${rings}`;
  }
  if (module.type === "pot") {
    return `<path class="leg" d="M0 20 H80 M40 20 V0"/><circle class="pot" cx="40" cy="22" r="16"/>
      ${knob("position", Number(module.settings.position), 40, 22)}`;
  }
  if (module.type === "led") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/><circle class="halo" cx="20" cy="20" r="46" fill="url(#halo-${module.settings.color})"/>
      <circle class="lens" cx="20" cy="20" r="13"/><path class="flat" d="M31 13 V27"/>`;
  }
  if (module.type === "supply" || module.type === "meter") {
    return `<rect class="case" x="0" y="0" width="120" height="160" rx="8"/>`;
  }
  if (module.type === "battery") {
    return `<path class="leg" d="M20 0 V16 M60 0 V16"/><rect class="cell c${String(module.settings.cell).replace(/\D/g, "")}" x="4" y="14" width="72" height="106" rx="8"/>`;
  }
  return `<line class="leg" x1="20" y1="0" x2="20" y2="18"/><path class="earth" d="M6 18 H34 M11 25 H29 M16 32 H24"/>`;
}

function breadboardMarkup(module: BoardModule): string {
  const type = CATALOG[module.type];
  const w = type.width * UNIT;
  const h = type.height * UNIT;
  const rails = Object.entries({ tp: -11, tn: 11, bp: -11, bn: 11 }).map(([rail, offset]) => {
    const y = ROWS[rail as keyof typeof ROWS] * UNIT;
    const plus = rail.endsWith("p");
    return `<path class="rail ${plus ? "positive" : "negative"}" d="M${UNIT - 8} ${y + offset} H${COLUMNS * UNIT + 8}"/>
      <text class="print" x="7" y="${y + 4}">${plus ? "+" : "−"}</text>`;
  }).join("");
  const letters = [..."abcdefghij"].map((row) => `<text class="print" x="7" y="${ROWS[row as keyof typeof ROWS] * UNIT + 4}">${row}</text>`).join("");
  const numbers = Array.from({ length: COLUMNS }, (_, i) => i + 1).filter((n) => n === 1 || n % 5 === 0)
    .map((n) => `<text class="print" x="${n * UNIT}" y="${ROWS.a * UNIT - 14}">${n}</text><text class="print" x="${n * UNIT}" y="${ROWS.j * UNIT + 22}">${n}</text>`).join("");
  const holes = type.pins.map((pin) =>
    `<circle class="pin hole" data-pin="${module.id}.${pin.name}" cx="${pin.x * UNIT}" cy="${pin.y * UNIT}" r="3.5"><title>${module.id}.${pin.name}</title></circle>`).join("");
  return `<g class="module" data-id="${module.id}" transform="translate(${module.x * UNIT} ${module.y * UNIT})">
    <rect class="hit" x="-4" y="-4" width="${w + 8}" height="${h + 8}" rx="8"/>
    <rect class="case" width="${w}" height="${h}" rx="8"/>
    <rect class="trough" x="14" y="${ROWS.e * UNIT + 18}" width="${w - 28}" height="${(ROWS.f - ROWS.e) * UNIT - 36}" rx="4"/>
    ${rails}${letters}${numbers}
    <text class="name" x="${w / 2}" y="${h + 20}">${escape(module.label ?? module.id)}</text>
    ${holes}
  </g>`;
}

/** What can be grabbed of a plugged part: only its body, so that the holes around it stay free. */
function body(module: BoardModule): string {
  const points = CATALOG[module.type].pins.map((pin) => {
    const at = pinPosition(module, pin.name);
    return { x: (at.x - module.x) * UNIT, y: (at.y - module.y) * UNIT };
  });
  const [a, b] = points;
  if (!b) return `<rect class="hit" x="${a.x - 14}" y="${a.y + 7}" width="28" height="30" rx="6"/>`;
  const flat = a.y === b.y;
  const x = flat ? Math.min(a.x, b.x) + 8 : a.x - 11;
  const y = flat ? a.y - 11 : Math.min(a.y, b.y) + 8;
  return `<rect class="hit" x="${x}" y="${y}" width="${flat ? Math.abs(b.x - a.x) - 16 : 22}" height="${flat ? 22 : Math.abs(b.y - a.y) - 16}" rx="6"/>`;
}

export function moduleMarkup(module: BoardModule, seated = false): string {
  if (CATALOG[module.type].holes) return breadboardMarkup(module);
  const type = CATALOG[module.type];
  const { width, height } = sizeOf(module);
  const w = width * UNIT;
  const h = height * UNIT;
  const turn = [
    "",
    `translate(${type.height * UNIT} 0) rotate(90)`,
    `translate(${type.width * UNIT} ${type.height * UNIT}) rotate(180)`,
    `translate(0 ${type.width * UNIT}) rotate(270)`,
  ][module.rotation];

  const pins = type.pins.map((pin) => {
    const at = pinPosition(module, pin.name);
    const x = (at.x - module.x) * UNIT;
    const y = (at.y - module.y) * UNIT;
    // plus, minus, anode and cathode are named next to their pin
    const sign = { plus: "+", minus: "−", anode: "+", cathode: "−", v: "VΩA", com: "COM" }[pin.name];
    // inside the case of an instrument, beside the leg of a part
    const inward = !!type.upright;
    const sideways = Math.abs(x - w / 2) > Math.abs(y - h / 2);
    const sx = inward ? x + Math.sign(w / 2 - x) * 14 : sideways ? x : x + 13;
    const sy = inward ? y + Math.sign(h / 2 - y) * (module.type === "battery" ? 22 : 14) : sideways ? y - 10 : y;
    const text = sign ? `<text class="sign" x="${sx}" y="${sy + 4}">${sign}</text>` : "";
    return `${text}<circle class="pin" data-pin="${module.id}.${pin.name}" cx="${x}" cy="${y}" r="6"><title>${module.id}.${pin.name}</title></circle>`;
  }).join("");

  let face = "";
  if (module.type === "supply") {
    // the face keeps clear of the sockets
    const c = module.settings.left ? 66 : 54;
    face = `<text x="${c}" y="22">Supply</text><text class="display" x="${c}" y="48"></text><text class="display second" x="${c}" y="68"></text>
      ${knob("volts", Number(module.settings.volts), c - 20, 96)}${knob("limit", Number(module.settings.limit), c + 22, 96)}
      <text class="print" x="${c - 20}" y="121">V</text><text class="print" x="${c + 22}" y="121">A limit</text>
      <g class="power" data-power="${module.id}" transform="translate(${c} 141)"><circle r="11"/><path d="M0 -6 V0 M-4 -3.5 A5.5 5.5 0 1 0 4 -3.5"/><title>Supply on or off</title></g>`;
  }
  if (module.type === "battery") {
    const [voltage, ...kind] = CELLS[module.settings.cell as Cell].name.split(" V ");
    face = `<text class="display" x="40" y="66">${voltage} V</text><text x="40" y="86">${kind.join("")}</text>`;
  }
  if (module.type === "meter") {
    const buttons = [["volts", "V"], ["amps", "A"], ["ohms", "Ω"]].map(([mode, sign], i) =>
      `<g class="mode${module.settings.mode === mode ? " active" : ""}" data-mode="${mode}" transform="translate(${30 + i * 30} 96)"><circle r="12"/><text y="4">${sign}</text><title>Measure ${mode}</title></g>`).join("");
    face = `<text x="60" y="22">Multimeter</text><rect class="screen" x="10" y="34" width="100" height="36" rx="4"/><text class="display" x="60" y="58"></text>${buttons}`;
  }
  const value = module.type === "resistor" || module.type === "pot" ? ` · ${formatOhms(Number(module.settings.ohms))}` : "";
  const symbol = type.upright ? (module.type === "battery" ? `translate(${w / 2 - 12} 100)` : `translate(${module.settings.left ? w - 30 : 6} 6)`) : `translate(${w - 14} -17)`;

  const grab = seated ? body(module) : `<rect class="hit" x="-4" y="-4" width="${w + 8}" height="${h + 8}" rx="8"/>`;
  const light = module.type === "led" ? ` ${module.settings.color}` : "";
  return `<g class="module${light}${seated ? " seated" : ""}${module.label ? " labelled" : ""}" data-id="${module.id}" transform="translate(${module.x * UNIT} ${module.y * UNIT})">
    ${grab}
    <g transform="${turn}">${artwork(module)}</g>
    ${face}
    <path class="symbol" transform="${symbol} scale(.75)" d="${SYMBOLS[module.type]}"/>
    <path class="burn" d="M${w / 2 - 12} ${h / 2 - 12} l24 24 m0 -24 l-24 24"/>
    <text class="name" x="${w / 2}" y="${h + 20}">${escape(module.label ?? module.id)}${value}</text>
    ${pins}
  </g>`;
}

type Point = { x: number; y: number };

const sagOf = (a: Point, b: Point) => 16 + 0.15 * Math.hypot(b.x - a.x, b.y - a.y);

/** The point halfway along a wire, where it can be taken to bend it. */
export function wireMiddle(a: Point, b: Point, bend?: [number, number]): Point {
  const [dx, dy] = bend ? [bend[0] * UNIT, bend[1] * UNIT] : [0, sagOf(a, b) * 0.75];
  return { x: (a.x + b.x) / 2 + dx, y: (a.y + b.y) / 2 + dy };
}

/**
 * One cubic Bézier with both handles shifted by the same amount, as in Sonority. Without a bend they
 * are below and the cable hangs; [0, 0] is a straight line.
 */
export function wirePath(a: Point, b: Point, bend?: [number, number]): string {
  const middle = wireMiddle(a, b, bend);
  // the curve reaches three quarters of the way to its handles
  const dx = ((middle.x - (a.x + b.x) / 2) * 4) / 3;
  const dy = ((middle.y - (a.y + b.y) / 2) * 4) / 3;
  return `M${a.x} ${a.y} C${a.x + dx} ${a.y + dy} ${b.x + dx} ${b.y + dy} ${b.x} ${b.y}`;
}
