import type { BoardModule } from "../core/board.ts";
import { CATALOG, CELLS, isPolar, type Cell } from "../core/catalog.ts";
import { BULBS, type Bulb } from "../core/devices.ts";
import { BLOCK_HALF, HALF, type Block, type Diagram, type Symbol } from "../core/schematic.ts";
import { formatFarads, formatOhms } from "./view.ts";
import { isHex, TRACE_COLORS } from "../core/led.ts";

const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

const ARROWS_OUT = "M7 0 l7 -5 m-4 0 h4 v4 M7 7 l7 -5 m-4 0 h4 v4";
const ARROWS_IN = "M-15 -13 l7 6 m-4 0 h4 v-4 M-18 -6 l7 6 m-4 0 h4 v-4";
const CIRCLE = "M0 -16 V-11 M-11 0 a11 11 0 1 0 22 0 a11 11 0 1 0 -22 0 M0 11 V16";
const RESISTOR = "M0 -16 V-12 M-5 -12 H5 V12 H-5 Z M0 12 V16";

/** The colours of the lenses and of the painted cases, as on the board. */
const LIGHTS: Record<string, string> = { red: "#ff2a1a", yellow: "#ffcc00", green: "#22d94f", blue: "#2f7bff", white: "#fffbe8" };
const PAINTED: Record<string, string> = { red: "#d9534f", orange: "#f0932b", yellow: "#f2c94c", green: "#3fa45b", blue: "#3d7fd9", black: "#6b6e76" }; // black a little lighter, for the dark background

/** The colour a module has on the board, none for grey and for parts without a colour. */
export function partColor(module: BoardModule): string | undefined {
  const lights = module.type === "led" || module.type === "display" || !!CATALOG[module.type].segments;
  const chosen = String(lights ? module.settings.color : module.settings.paint);
  return isHex(chosen) ? chosen : (lights ? LIGHTS : PAINTED)[chosen];
}

/** A probe of the scope has the colour of its channel. */
function probeColor(module: BoardModule, pin: string): string | undefined {
  const channel = module.type === "scope" && /^ch([12])$/i.exec(pin);
  if (!channel) return partColor(module);
  const set = String(module.settings[`trace${channel[1]}`]);
  return isHex(set) ? set : TRACE_COLORS[set];
}

/** The opening of a part, with its colour if it has one. */
const part = (id: string, color: string | undefined, rest = "") =>
  `<g class="part${color ? " coloured" : ""}" data-part="${id}"${color ? ` style="--part:${color}"` : ""}${rest}>`;

/** Standing symbols around 0, 0, their leads reach to ±HALF, the first pin on top. */
function path(module: BoardModule): string {
  const diode = "M0 -16 V-7 M-8 -7 H8 L0 6 Z M-8 6 H8 M0 6 V16";
  switch (module.type) {
    case "resistor": return RESISTOR;
    case "pot": return `${RESISTOR} M-14 0 H-5 M-9 -3 L-5 0 L-9 3`;
    case "ldr": return `${RESISTOR} ${ARROWS_IN}`;
    case "diode": return diode;
    case "led": return `${diode} ${ARROWS_OUT}`;
    case "capacitor": return `M0 -16 V-3 M-10 -3 H10 M-10 3 H10 M0 3 V16${isPolar(module.settings) ? " M-12 -10 h6 m-3 -3 v6" : ""}`;
    case "switch": return `M0 -16 V-8 M0 8 V16 M0 8 ${module.settings.closed ? "L0 -8" : "L-9 -7"}`;
    case "button": return "M0 -16 V-7 M0 7 V16 M-8 -7 V7 M-8 0 H-14 M-14 -4 V4";
    case "supply":
    case "battery": return "M0 -16 V-4 M-11 -4 H11 M-5 3 H5 M0 3 V16 M7 -11 h6 m-3 -3 v6";
    case "generator": return `${CIRCLE} M-7 0 q3.5 -8 7 0 t7 0`;
    case "speaker": return "M0 -16 V-5 H-4 M0 16 V5 H-4 M-4 -5 V5 H3 V-5 Z M3 -5 L11 -12 V12 L3 5";
    case "meter":
    case "motor": return CIRCLE;
    case "lamp": return `${CIRCLE} M-8 -8 L8 8 M8 -8 L-8 8`;
    case "buzzer": return "M0 -16 V-5 H2 M0 16 V5 H2 M2 -10 V10 M2 -10 a11 10 0 0 1 0 20";
    case "npn":
    case "pnp": return `M-14 0 H-7 M-7 -9 V9 M-7 -4 L0 -11 V-16 M-7 4 L0 11 V16`;
    default: return "M0 -16 V16";
  }
}

/** The arrow of a transistor, at the emitter, which is the second end. */
const arrow = (type: string) => (type === "npn" ? "M0 11 l-6 -1 m6 1 l-1 -6" : "M-7 4 l6 1 m-6 -1 l1 6");

function value(module: BoardModule): string {
  const s = module.settings;
  if (module.type === "resistor" || module.type === "pot") return formatOhms(Number(s.ohms));
  if (module.type === "capacitor") return formatFarads(Number(s.farads));
  if (module.type === "supply") return `${s.volts} V`;
  if (module.type === "lamp") return `${BULBS[s.bulb as Bulb].volts} V`;
  if (module.type === "battery") return `${CELLS[s.cell as Cell].name.split(" V ")[0]} V`;
  return "";
}

function symbol(at: Symbol, whole: BoardModule): string {
  // one contact of a DIP switch looks like a switch of its own, with the number after the name
  const module = at.position ? { ...whole, type: "switch", settings: { ...whole.settings, closed: !!whole.settings[`s${at.position}`] } } : whole;
  const transistor = at.type === "npn" || at.type === "pnp";
  const d = transistor ? `${path(module)} ${arrow(at.type)}` : path(module);
  // a transistor is mirrored, its base stays on the left; everything else is turned
  const turn = !at.flipped ? "" : transistor || at.type === "pot" ? "scale(1 -1)" : "rotate(180)";
  const letter = at.type === "meter" ? { volts: "V", amps: "A", ohms: "Ω" }[String(module.settings.mode)] : at.type === "motor" ? "M" : "";
  const mode = letter ? `<text class="mode" y="4">${letter}</text>` : "";
  const name = `${module.label ?? module.id}${at.position ? ` ${at.position}` : ""}`;
  return `${part(module.id, partColor(module), ` transform="translate(${at.x} ${at.y})"`)}
    <rect x="-20" y="${-HALF - 4}" width="56" height="${2 * HALF + 8}" rx="4"/>
    <path transform="${turn}" d="${d}"/>${mode}
    <text x="14" y="-6">${escape(name)}</text><text class="value" x="14" y="${at.type === "led" ? 17 : 5}">${value(module)}</text>
    <title>${escape(name)}</title></g>`;
}

function block({ id, type, x, y, width, pins }: Block, module: BoardModule): string {
  const name = module.label ?? module.id;
  const kind = type === "gate" ? `${CATALOG[type].chip!.title}${module.settings.kind}` : CATALOG[type].chip?.title ?? "LED bar";
  const labels = pins.map((pin) => `<text class="pin-name" x="${pin.x}" y="${y + (pin.up ? 12 - BLOCK_HALF : BLOCK_HALF - 5)}">${pin.name}</text>`).join("");
  return `${part(id, partColor(module))}
    <path d="M${x} ${y - BLOCK_HALF} h${width} v${2 * BLOCK_HALF} h${-width} Z"/>
    <rect x="${x}" y="${y - BLOCK_HALF}" width="${width}" height="${2 * BLOCK_HALF}"/>${labels}
    <text class="chip-name" x="${x + width / 2}" y="${y + 4}">${escape(name)} <tspan>${escape(kind)}</tspan></text></g>`;
}

export function schematicMarkup(diagram: Diagram, modules: BoardModule[]): string {
  const of = new Map(modules.map((m) => [m.id, m]));
  const lines = diagram.lines.map(([a, b, c, d]) => `M${a} ${b} L${c} ${d}`).join(" ");
  const dots = diagram.dots.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3"/>`).join("");
  const tags = diagram.tags.map(({ id, pin, x, y }) => {
    const ground = pin === "GND";
    const body = ground
      ? `<path d="M0 0 V6 M-8 6 H8 M-5 10 H5 M-2 14 H2"/>`
      : `<circle class="probe" r="4"/><text x="0" y="-7" text-anchor="middle">${pin}</text>`;
    return `${part(id, probeColor(of.get(id)!, pin), ` transform="translate(${x} ${y})"`)}${body}</g>`;
  }).join("");
  return `<path class="net" d="${lines}"/><g class="dots">${dots}</g>${diagram.symbols.map((s) => symbol(s, of.get(s.id)!)).join("")}${diagram.blocks.map((b) => block(b, of.get(b.id)!)).join("")}${tags}`;
}
