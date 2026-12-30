import { pinPosition, sizeOf, type BoardModule } from "../core/board.ts";
import { CATALOG } from "../core/catalog.ts";
import { colorRings } from "../core/colorcode.ts";

/** Pixels per grid unit at zoom 1. */
export const UNIT = 20;

export const NAMES: Record<string, string> = { resistor: "Resistor", led: "LED", supply: "Supply", ground: "Ground" };

export const formatOhms = (value: number) =>
  value >= 1e6 ? `${value / 1e6} MΩ` : value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`;

/** Schematic symbols, drawn in a box of 32 × 20. */
const SYMBOLS: Record<string, string> = {
  resistor: "M0 10 H6 M26 10 H32 M6 5 H26 V15 H6 Z",
  led: "M0 12 H10 M20 12 H32 M10 6 V18 L20 12 Z M20 6 V18 M18 5 L23 0 M23 8 L28 3",
  supply: "M0 10 H12 M20 10 H32 M12 1 V19 M20 5 V15",
  ground: "M16 0 V8 M6 8 H26 M10 13 H22 M14 18 H18",
};

/** The drawing of a module without rotation, with its top left corner at 0, 0. */
function artwork(module: BoardModule): string {
  if (module.type === "resistor") {
    const rings = colorRings(Number(module.settings.ohms))
      .map((color, i) => `<rect class="ring ${color}" x="${[24, 33, 42, 54][i]}" y="9" width="5" height="22"/>`)
      .join("");
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><rect class="resistor" x="14" y="9" width="52" height="22" rx="8"/>${rings}`;
  }
  if (module.type === "led") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/><circle class="halo" cx="20" cy="20" r="46" fill="url(#halo)"/>
      <circle class="lens" cx="20" cy="20" r="13"/><path class="flat" d="M31 13 V27"/>`;
  }
  if (module.type === "supply") {
    return `<rect class="case" x="0" y="0" width="120" height="160" rx="8"/>`;
  }
  return `<line class="leg" x1="20" y1="0" x2="20" y2="18"/><path class="earth" d="M6 18 H34 M11 25 H29 M16 32 H24"/>`;
}

export function moduleMarkup(module: BoardModule): string {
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
    const sign = { plus: "+", minus: "−", anode: "+", cathode: "−" }[pin.name];
    // inside the case of the supply, beside the leg of a part
    const inward = module.type === "supply";
    const sideways = Math.abs(x - w / 2) > Math.abs(y - h / 2);
    const sx = inward ? x + Math.sign(w / 2 - x) * 14 : sideways ? x : x + 13;
    const sy = inward ? y + Math.sign(h / 2 - y) * 14 : sideways ? y - 10 : y;
    const text = sign ? `<text class="sign" x="${sx}" y="${sy + 4}">${sign}</text>` : "";
    return `${text}<circle class="pin" data-pin="${module.id}.${pin.name}" cx="${x}" cy="${y}" r="6"><title>${module.id}.${pin.name}</title></circle>`;
  }).join("");

  let face = "";
  if (module.type === "supply") {
    face = `<text x="${w / 2}" y="${h / 2 - 22}">Supply</text><text class="display" x="${w / 2}" y="${h / 2 + 8}"></text>
      <g class="power" data-power="${module.id}" transform="translate(${w / 2} ${h / 2 + 36})"><circle r="11"/><path d="M0 -6 V0 M-4 -3.5 A5.5 5.5 0 1 0 4 -3.5"/><title>Supply on or off</title></g>`;
  }
  const value = module.type === "resistor" ? ` · ${formatOhms(Number(module.settings.ohms))}` : "";
  const symbol = module.type === "supply" ? `translate(6 6)` : `translate(${w - 14} -17)`;

  return `<g class="module" data-id="${module.id}" transform="translate(${module.x * UNIT} ${module.y * UNIT})">
    <rect class="hit" x="-4" y="-4" width="${w + 8}" height="${h + 8}" rx="8"/>
    <g transform="${turn}">${artwork(module)}</g>
    ${face}
    <path class="symbol" transform="${symbol} scale(.75)" d="${SYMBOLS[module.type]}"/>
    <path class="burn" d="M${w / 2 - 12} ${h / 2 - 12} l24 24 m0 -24 l-24 24"/>
    <text class="name" x="${w / 2}" y="${h + 20}">${module.id}${value}</text>
    ${pins}
  </g>`;
}

/** A cable that hangs: one cubic Bézier with both handles below, as in Sonority. */
export function wirePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const sag = 16 + 0.15 * Math.hypot(b.x - a.x, b.y - a.y);
  return `M${a.x} ${a.y} C${a.x} ${a.y + sag} ${b.x} ${b.y + sag} ${b.x} ${b.y}`;
}
