import { pinPosition, scaleOf, sizeOf, type BoardModule } from "../core/board.ts";
import { isHex, TRACE_COLORS } from "../core/led.ts";
import { CATALOG, CELLS, COLUMNS, ROWS, TIMEBASES, WAVES, isPolar, rangeLimits, rangeOf, type Cell, VDIVS } from "../core/catalog.ts";
import { GATE_KINDS } from "../core/chips.ts";
import { BULBS, type Bulb } from "../core/devices.ts";
import { colorRings } from "../core/colorcode.ts";

/** Pixels per grid unit at zoom 1. */
export const UNIT = 20;

export const NAMES: Record<string, string> = { resistor: "Resistor", pot: "Potentiometer", capacitor: "Capacitor", switch: "Switch", dip4: "DIP switch 4", dip8: "DIP switch 8", button: "Push button", generator: "Generator", scope: "Oscilloscope", led: "LED", diode: "Diode", npn: "NPN transistor", pnp: "PNP transistor", ldr: "Light sensor (LDR)", timer: "555 timer", gate: "Logic gates", inverter: "Inverters", opamp: "Op-amp", ring: "Decade counter 4017", counter: "Counter 4026", display: "7-segment display", supply: "Supply", battery: "Battery", meter: "Multimeter", ground: "Ground", breadboard: "Breadboard", lamp: "Lamp", buzzer: "Buzzer", motor: "Motor", speaker: "Speaker", amp: "Amplifier LM386", analog: "Analog switch 4066", shift: "Shift register 74HC595", bar8: "LED bar 8", bar10: "LED bar 10" };

export const formatOhms = (value: number) =>
  value >= 1e6 ? `${value / 1e6} MΩ` : value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`;

export const formatFarads = (value: number) =>
  value >= 1e-6 ? `${Number((value * 1e6).toPrecision(3))} µF` : `${Number((value * 1e9).toPrecision(3))} nF`;

const short = (value: number) => Number(value.toPrecision(3));
export const formatHz = (hz: number) => `${short(hz / rangeOf(hz))} ${{ 1: "Hz", 1000: "kHz", 1000000: "MHz" }[rangeOf(hz)]}`;
export const formatSeconds = (s: number) =>
  s >= 1 || s === 0 ? `${short(s)} s` : s >= 1e-3 ? `${short(s * 1e3)} ms` : s >= 1e-6 ? `${short(s * 1e6)} µs` : `${short(s * 1e9)} ns`;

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
  capacitor: "M0 10 H13 M19 10 H32 M13 2 V18 M19 2 V18",
  switch: "M0 12 H9 M23 12 H32 M9 12 L23 3",
  button: "M0 14 H9 M23 14 H32 M9 8 H23 M16 8 V2 M12 2 H20",
  generator: "M0 10 H7 M25 10 H32 M7 10 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M11 10 q2.5 -6 5 0 t5 0",
  scope: "M5 2 H27 V18 H5 Z M8 12 H12 V7 H18 V12 H24",
  diode: "M0 10 H10 M20 10 H32 M10 4 V16 L20 10 Z M20 4 V16",
  npn: "M0 10 H11 M11 3 V17 M11 7 L23 0 M11 13 L23 20 M23 20 L16 19 M23 20 L21 13",
  pnp: "M0 10 H11 M11 3 V17 M11 7 L23 0 M11 13 L23 20 M11 13 L18 14 M11 13 L13 20",
  ldr: "M0 12 H6 M26 12 H32 M6 7 H26 V17 H6 Z M8 0 L14 6 M10 6 H14 V2 M17 0 L23 6 M19 6 H23 V2",
  lamp: "M0 10 H7 M25 10 H32 M7 10 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M10 4 L22 16 M22 4 L10 16",
  buzzer: "M0 15 H32 M7 15 a9 10 0 0 1 18 0",
  speaker: "M2 7 H9 L18 0 V20 L9 13 H2 Z M23 5 q5 5 0 10",
  motor: "M0 10 H7 M25 10 H32 M7 10 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M12 14 V6 L16 11 L20 6 V14",
  ground: "M16 0 V8 M6 8 H26 M10 13 H22 M14 18 H18",
};
/** Clicks from one scale of a scope channel to the next, the largest one at the left. */
function vdivKnob() {
  const steps = [...VDIVS].reverse();
  return {
    toTurn: (v: number) => steps.filter((s) => s > v).length / (steps.length - 1),
    fromTurn: (t: number) => steps[Math.round(t * (steps.length - 1))],
  };
}


/** How a knob turns a setting: from 0 at its left stop to 1 at its right one. */
export const KNOBS = {
  position: { toTurn: (v: number) => v / 100, fromTurn: (t: number) => Math.round(t * 100) },
  // clicks from one time base to the next
  timebase: {
    toTurn: (v: number) => TIMEBASES.filter((t) => t < v).length / (TIMEBASES.length - 1),
    fromTurn: (t: number) => TIMEBASES[Math.round(t * (TIMEBASES.length - 1))],
  },
  // to the right the curve grows, so fewer volts make a division
  vdiv1: vdivKnob(),
  vdiv2: vdivKnob(),
  // turns through the range that is chosen, Hz, kHz or MHz
  hz: {
    toTurn: (v: number) => {
      const [min, max] = rangeLimits(rangeOf(v));
      return Math.max(0, Math.log(v / rangeOf(v) / min) / Math.log(max / min));
    },
    fromTurn: (t: number, now: number) => {
      const [min, max] = rangeLimits(rangeOf(now));
      return Math.min(max, Number((min * (max / min) ** t).toPrecision(2))) * rangeOf(now);
    },
  },
  amplitude: { toTurn: (v: number) => v / 10, fromTurn: (t: number) => Math.round(t * 100) / 10 },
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

/** Where 0 V lies on the screen of a scope: two divisions below the middle, most signals are positive. */
const ZERO = 148;

/** The channels of the scope, each with the colour of its trace on the socket and its names. */
const CHANNELS: Record<string, string> = { ch1: "one", ch2: "two" };

export const scopeLegend = ({ timebase, vdiv1, vdiv2, on1, on2 }: BoardModule["settings"]) =>
  `${formatSeconds(Number(timebase))}/div · <tspan class="one">CH1 ${on1 ? `${vdiv1} V` : "off"}</tspan> · <tspan class="two">CH2 ${on2 ? `${vdiv2} V` : "off"}</tspan>`;

/** The trace of one channel as points of a line, cut off at the edges of the screen. */
export const tracePoints = (values: number[], vdiv: number) =>
  values.map((v, i) => `${20 + i},${Math.min(188, Math.max(28, ZERO - (v / vdiv) * 20)).toFixed(1)}`).join(" ");

/** What is written on the package of a chip. */
function chipTitle(module: BoardModule): string {
  const { title } = CATALOG[module.type].chip!;
  if (module.type !== "gate") return title;
  const kind = String(module.settings.kind);
  return `${title}${kind} ${GATE_KINDS[kind].name}`;
}

/** The seven segments and the point as lines, in the order of SEGMENTS. */
const SEGMENT_LINES = ["M33 17 H47", "M48 18 V29", "M48 31 V42", "M33 43 H47", "M32 31 V42", "M32 18 V29", "M33 30 H47", "M55 43 h.1"];

/** A package with two rows of legs, seen from above. */
function packageArtwork(module: BoardModule): string {
  const type = CATALOG[module.type];
  const w = type.width * UNIT;
  const legs = type.pins.map((p) => `M${p.x * UNIT} ${p.y ? 60 : 0} V${p.y ? 50 : 10}`).join(" ");
  if (module.type === "display") {
    return `<path class="leg" d="${legs}"/><rect class="package" x="-9" y="8" width="${w + 18}" height="44" rx="3"/>
      ${SEGMENT_LINES.map((d) => `<path class="segment" d="${d}"/><path class="seg" d="${d}"/>`).join("")}`;
  }
  const names = type.pins.map((pin, i) =>
    `<text class="kind pin-name" x="${pin.x * UNIT}" y="${pin.y ? 46 : 20}">${type.chip!.pins[i].print}</text>`).join("");
  return `<path class="leg" d="${legs}"/><rect class="package" x="-9" y="8" width="${w + 18}" height="44" rx="3"/>
    <path class="notch" d="M-9 26 a4 4 0 0 1 0 8"/>
    ${names}<text class="kind chip-title" x="${w / 2}" y="34">${chipTitle(module)}</text>`;
}

/** A DIP package with a lever for every contact, up is on. */
function dipArtwork(module: BoardModule): string {
  const type = CATALOG[module.type];
  const w = type.width * UNIT;
  const legs = type.pins.map((p) => `M${p.x * UNIT} ${p.y ? 60 : 0} V${p.y ? 50 : 10}`).join(" ");
  const levers = Array.from({ length: type.contacts! }, (_, i) => {
    const on = !!module.settings[`s${i + 1}`];
    const x = i * UNIT;
    return `<g class="lever${on ? " on" : ""}" data-lever="${module.id} s${i + 1}"><rect class="slot" x="${x - 6}" y="12" width="12" height="27" rx="2"/>
      <rect class="handle" x="${x - 4}" y="${on ? 14 : 26}" width="8" height="11" rx="1.5"/><title>${i + 1}: ${on ? "on" : "off"}</title></g>
      <text class="kind pin-name" x="${x}" y="48">${i + 1}</text>`;
  }).join("");
  return `<path class="leg" d="${legs}"/><rect class="package" x="-9" y="8" width="${w + 18}" height="44" rx="3"/>${levers}`;
}

/** A DIP package with a bar of light for every segment. */
function barArtwork(module: BoardModule): string {
  const type = CATALOG[module.type];
  const w = type.width * UNIT;
  const legs = type.pins.map((p) => `M${p.x * UNIT} ${p.y ? 60 : 0} V${p.y ? 50 : 10}`).join(" ");
  const segments = Array.from({ length: type.segments! }, (_, i) => {
    const x = i * UNIT - 5;
    return `<g class="cell"><rect class="dark" x="${x}" y="13" width="10" height="34" rx="2"/><rect class="light" x="${x}" y="13" width="10" height="34" rx="2"/><path class="cross" d="M${x + 1} 24 l8 12 m0 -12 l-8 12"/></g>`;
  }).join("");
  return `<path class="leg" d="${legs}"/><rect class="package" x="-9" y="8" width="${w + 18}" height="44" rx="3"/>${segments}`;
}

/** The drawing of a module without rotation, with its top left corner at 0, 0. */
function artwork(module: BoardModule): string {
  if (CATALOG[module.type].chip) return packageArtwork(module);
  if (CATALOG[module.type].contacts) return dipArtwork(module);
  if (CATALOG[module.type].segments) return barArtwork(module);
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
  if (module.type === "lamp") {
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><circle class="halo" cx="40" cy="16" r="56" fill="url(#halo-lamp)"/>
      <rect class="socket" x="29" y="22" width="22" height="12" rx="2"/><circle class="glass" cx="40" cy="14" r="15"/><path class="filament" d="M34 23 V14 l3 -5 l3 6 l3 -6 l3 5 V23"/>`;
  }
  if (module.type === "buzzer") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/><circle class="buzzer" cx="20" cy="20" r="17"/><circle class="hole-of-buzzer" cx="20" cy="20" r="4"/>
      <path class="waves" d="M10 -2 q10 -8 20 0 M6 -8 q14 -12 28 0"/>`;
  }
  if (module.type === "speaker") {
    return `<path class="leg" d="M0 40 H24 M0 80 H24"/><rect class="case" x="16" y="4" width="100" height="112" rx="12"/>
      <circle class="surround" cx="66" cy="60" r="42"/><circle class="cone" cx="66" cy="60" r="33"/><circle class="dome" cx="66" cy="60" r="13"/>
      <path class="waves" d="M122 40 q12 20 0 40 M130 30 q18 30 0 60"/>`;
  }
  if (module.type === "motor") {
    return `<path class="leg" d="M0 20 H24 M0 60 H24"/><rect class="case" x="14" y="2" width="104" height="76" rx="30"/>
      <circle class="shaft-plate" cx="68" cy="40" r="28"/><g class="rotor" data-center="68 40"><path d="M68 18 V62 M46 40 H90"/><circle cx="68" cy="23" r="5"/></g><circle class="shaft" cx="68" cy="40" r="6"/>`;
  }
  if (module.type === "led") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/><circle class="halo" cx="20" cy="20" r="46" fill="url(#halo-${isHex(module.settings.color) ? module.id : module.settings.color})"/>
      <circle class="lens" cx="20" cy="20" r="13"/><path class="flat" d="M31 13 V27"/>`;
  }
  if (module.type === "diode") {
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><rect class="diode" x="18" y="11" width="44" height="18" rx="4"/><rect class="band" x="49" y="11" width="7" height="18"/>`;
  }
  if (module.type === "npn" || module.type === "pnp") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/><path class="package" d="M-4 37 V17 Q-4 3 20 3 Q44 3 44 17 V37 Z"/>`;
  }
  if (module.type === "ldr") {
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><circle class="sensor" cx="40" cy="20" r="15"/><path class="meander" d="M31 12 H49 M49 12 V16 H31 V20 H49 V24 H31 V28 H49"/>`;
  }
  if (module.type === "supply" || module.type === "meter") {
    return `<rect class="case" x="0" y="0" width="120" height="160" rx="8"/>`;
  }
  if (module.type === "generator") return `<rect class="case" x="0" y="0" width="120" height="180" rx="8"/>`;
  if (module.type === "scope") return `<rect class="case" x="0" y="0" width="240" height="240" rx="8"/>`;
  if (module.type === "capacitor") {
    return `<line class="leg" x1="0" y1="20" x2="40" y2="20"/>${isPolar(module.settings)
      ? `<circle class="can" cx="20" cy="20" r="14"/><path class="stripe" d="M29 9 A14 14 0 0 1 29 31 Z"/>`
      : `<ellipse class="disc" cx="20" cy="20" rx="11" ry="13"/>`}`;
  }
  if (module.type === "switch" || module.type === "button") {
    return `<line class="leg" x1="0" y1="20" x2="80" y2="20"/><rect class="base" x="14" y="7" width="52" height="26" rx="6"/>`;
  }
  if (module.type === "battery") {
    return `<path class="leg" d="M20 0 V16 M60 0 V16"/><rect class="cell c${String(module.settings.cell).replace(/\D/g, "")}" x="4" y="14" width="72" height="106" rx="8"/>`;
  }
  return `<line class="leg" x1="20" y1="0" x2="20" y2="18"/><path class="earth" d="M6 18 H34 M11 25 H29 M16 32 H24"/>`;
}

/** How bright a colour like #ff8800 looks, from 0 to 255. */
const brightness = (hex: string) => [1, 3, 5].reduce((sum, i, n) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.299, 0.587, 0.114][n], 0);

/** On a dark case the print is white, on another painted one it stays dark, grey keeps the look's own. */
function printShade(chosen: string): string {
  if (chosen === "grey") return "";
  return ["red", "green", "blue", "black"].includes(chosen) || (isHex(chosen) && brightness(chosen) < 150) ? " shade" : " bright";
}

function breadboardMarkup(module: BoardModule): string {
  const type = CATALOG[module.type];
  const w = type.width * UNIT;
  const h = type.height * UNIT;
  const rails = Object.entries({ tp: -11, tn: 11, bp: -11, bn: 11 }).map(([rail, offset]) => {
    const y = ROWS[rail as keyof typeof ROWS] * UNIT;
    const plus = rail.endsWith("p");
    const line = `d="M${UNIT - 8} ${y + offset} H${COLUMNS * UNIT + 8}"`;
    return `<path class="rail-back" ${line}/><path class="rail ${plus ? "positive" : "negative"}" ${line}/>
      <text class="print" x="7" y="${y + 4}">${plus ? "+" : "−"}</text>`;
  }).join("");
  const letters = [..."abcdefghij"].map((row) => `<text class="print" x="7" y="${ROWS[row as keyof typeof ROWS] * UNIT + 4}">${row}</text>`).join("");
  const numbers = Array.from({ length: COLUMNS }, (_, i) => i + 1).filter((n) => n === 1 || n % 5 === 0)
    .map((n) => `<text class="print" x="${n * UNIT}" y="${ROWS.a * UNIT - 14}">${n}</text><text class="print" x="${n * UNIT}" y="${ROWS.j * UNIT + 22}">${n}</text>`).join("");
  const holes = type.pins.map((pin) =>
    `<circle class="pin hole" data-pin="${module.id}.${pin.name}" cx="${pin.x * UNIT}" cy="${pin.y * UNIT}" r="3.5"><title>${module.id}.${pin.name}</title></circle>`).join("");
  const chosen = String(module.settings.paint);
  const paint = isHex(chosen) ? "own" : chosen;
  const tint = isHex(chosen) ? ` style="--paint:${chosen}"` : "";
  return `<g class="module board paint-${paint}${printShade(chosen)}" data-id="${module.id}"${tint} transform="translate(${module.x * UNIT} ${module.y * UNIT})">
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
  // a package is grabbed between its two rows of pins
  if (CATALOG[module.type].chip || CATALOG[module.type].contacts || CATALOG[module.type].segments) {
    const { width, height } = sizeOf(module);
    const along = module.rotation % 2;
    return `<rect class="hit" x="${along ? 9 : -9}" y="${along ? -9 : 9}" width="${width * UNIT + (along ? -18 : 18)}" height="${height * UNIT + (along ? 18 : -18)}" rx="4"/>`;
  }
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
  // an instrument is drawn in its usual size and scaled as a whole
  const k = scaleOf(module);
  const w0 = w / k;
  const h0 = h / k;
  const turn = [
    "",
    `translate(${type.height * UNIT} 0) rotate(90)`,
    `translate(${type.width * UNIT} ${type.height * UNIT}) rotate(180)`,
    `translate(0 ${type.width * UNIT}) rotate(270)`,
  ][module.rotation];

  let signs = "";
  const transistor = module.type === "npn" || module.type === "pnp";
  /** A point of the unturned drawing of a transistor, where its turned drawing has it. */
  const turned = (x: number, y: number): [number, number] =>
    ([[x, y], [40 - y, x], [40 - x, 40 - y], [y, 40 - x]] as [number, number][])[module.rotation];
  const pins = type.pins.map((pin) => {
    const at = pinPosition(module, pin.name);
    const px = (at.x - module.x) * UNIT;
    const py = (at.y - module.y) * UNIT;
    const x = px / k;
    const y = py / k;
    // plus, minus, anode and cathode are named next to their pin
    const names: Record<string, string> = { plus: "+", minus: "−", anode: "+", cathode: "−", v: "VΩA", com: "COM", out: "OUT", ch1: "CH1", ch2: "CH2" };
    if (type.upright) names.gnd = "GND";
    // a small capacitor may be turned either way
    // a chip has its names printed on it
    const sign = type.chip || (module.type === "capacitor" && !isPolar(module.settings)) ? undefined : names[pin.name];
    // inside the case of an instrument, beside the leg of a part
    const inward = !!type.upright;
    const sideways = Math.abs(x - w0 / 2) > Math.abs(y - h0 / 2);
    const sx = inward ? (module.type === "scope" ? x : x + Math.sign(w0 / 2 - x) * (module.type === "generator" ? 16 : 14)) : sideways ? x : x + 13;
    const sy = inward ? (module.type === "generator" ? y + (pin.name === "gnd" ? 15 : -12) : y + Math.sign(h0 / 2 - y) * (module.type === "battery" ? 22 : 14)) : sideways ? y - 10 : y;
    const channel = CHANNELS[pin.name];
    const key = pin.name === "ch1" ? "on1" : "on2";
    const state = channel ? `${channel}${module.settings[key] ? "" : " off"}` : "";
    // the name of a channel is also its switch
    if (channel) signs += `<g class="channel-switch ${state}" data-channel="${module.id} ${key}"><rect x="${sx - 17}" y="${sy - 7}" width="34" height="15" rx="4"/><text class="sign" x="${sx}" y="${sy + 4}">${sign}</text><title>Channel ${sign!.slice(2)} on or off</title></g>`;
    else if (sign) signs += `<text class="sign" x="${sx}" y="${sy + 4}">${sign}</text>`;
    return `<circle class="pin${channel ? ` channel ${state}` : ""}" data-pin="${module.id}.${pin.name}" cx="${px}" cy="${py}" r="6"><title>${module.id}.${pin.name}</title></circle>`;
  }).join("");

  let face = "";
  if (transistor) {
    // the three legs are too close for names beside them, so they stand on the package
    face = [["C", 3, 11], ["B", 20, 11], ["E", 37, 11], [module.type.toUpperCase(), 20, 31]].map(([text, x, y]) => {
      const [tx, ty] = turned(Number(x), Number(y));
      return `<text class="kind" x="${tx}" y="${ty + 3}">${text}</text>`;
    }).join("");
  }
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
  if (module.type === "switch") {
    const x = module.settings.closed ? 50 : 30;
    face = `<g class="toggle${module.settings.closed ? " closed" : ""}" data-toggle="${module.id}"><rect x="20" y="11" width="40" height="18" rx="9"/><circle cx="${x}" cy="20" r="8"/><title>Open or close</title></g>`;
  }
  if (module.type === "button") {
    face = `<g class="press" data-press="${module.id}"><circle cx="40" cy="20" r="11"/><title>Hold to close, Shift-click to keep it down</title></g>`;
  }
  if (module.type === "generator") {
    const c = module.settings.left ? 66 : 54;
    const shapes: Record<string, string> = { square: "M-6 4 V-4 H0 V4 H6 V-4", sine: "M-7 0 q3.5 -8 7 0 t7 0", triangle: "M-7 4 L-3 -4 L3 4 L7 -4" };
    const buttons = WAVES.map((shape, i) =>
      `<g class="mode${module.settings.wave === shape ? " active" : ""}" data-wave="${shape}" transform="translate(${c - 28 + i * 28} 80)"><circle r="11"/><path d="${shapes[shape]}"/><title>${shape}</title></g>`).join("");
    const range = rangeOf(Number(module.settings.hz));
    const ranges = [[1, "Hz"], [1000, "kHz"], [1e6, "MHz"]].map(([value, unit], i) =>
      `<g class="mode${range === value ? " active" : ""}" data-range="${value}" transform="translate(${c - 30 + i * 30} 104)"><rect x="-14" y="-9" width="28" height="18" rx="9"/><text y="4">${unit}</text><title>${unit}</title></g>`).join("");
    face = `<text x="60" y="22">Generator</text><text class="display" x="${c}" y="46"></text><text class="display second" x="${c}" y="62"></text>${buttons}${ranges}
      ${knob("hz", Number(module.settings.hz), c - 20, 132)}${knob("amplitude", Number(module.settings.amplitude), c + 22, 132)}
      <text class="print" x="${c - 20}" y="155">Freq.</text><text class="print" x="${c + 22}" y="155">Ampl.</text>
      <g class="power" data-power="${module.id}" transform="translate(${c} 166)"><circle r="10"/><path d="M0 -5 V0 M-3.5 -3 A5 5 0 1 0 3.5 -3"/><title>Generator on or off</title></g>`;
  }
  if (module.type === "scope") {
    const { timebase } = module.settings;
    const lines = Array.from({ length: 9 }, (_, i) => `M${40 + i * 20} 28 v160`).join("") + Array.from({ length: 7 }, (_, i) => `M20 ${48 + i * 20} h200`).join("");
    face = `<text x="120" y="19">Oscilloscope</text><rect class="tube" x="20" y="28" width="200" height="160" rx="3"/>
      <path class="graticule" d="${lines}"/><path class="zero" d="M20 ${ZERO} h200"/>
      <polyline class="trace one"/><polyline class="trace two"/>
      ${CATALOG.scope.arrange!(module.settings).map((at, i) => {
        // a knob stands over its socket, the one for the time over GND; a little to the left for its name
        const x = at.x * UNIT - 8;
        const n = i < 2 ? i + 1 : 0; // the sockets are CH1, CH2, GND
        const key = n ? (`vdiv${n}` as "vdiv1" | "vdiv2") : "timebase";
        return `<g class="dial${n ? ` ${n === 1 ? "one" : "two"}` : ""}">${knob(key, Number(module.settings[key]), x, 205)}</g><text class="print" x="${x + 28}" y="209">${n ? "V/div" : "Time"}</text>`;
      }).join("")}
      <text class="legend" x="120" y="41">${scopeLegend(module.settings)}</text>`;
  }
  if (module.type === "meter") {
    const buttons = [["volts", "V"], ["amps", "A"], ["ohms", "Ω"]].map(([mode, sign], i) =>
      `<g class="mode${module.settings.mode === mode ? " active" : ""}" data-mode="${mode}" transform="translate(${30 + i * 30} 96)"><circle r="12"/><text y="4">${sign}</text><title>Measure ${mode}</title></g>`).join("");
    face = `<text x="60" y="22">Multimeter</text><rect class="screen" x="10" y="34" width="100" height="36" rx="4"/><text class="display" x="60" y="58"></text>${buttons}`;
  }
  const value = module.type === "resistor" || module.type === "pot" ? ` · ${formatOhms(Number(module.settings.ohms))}`
    : module.type === "capacitor" ? ` · ${formatFarads(Number(module.settings.farads))}`
    : module.type === "ldr" ? ` · ${module.settings.light} % light`
    : module.type === "lamp" ? ` · ${BULBS[module.settings.bulb as Bulb].volts} V`
    : module.type === "motor" && module.settings.load ? ` · ${module.settings.load} % load`
    : module.type === "buzzer" && module.settings.sound === "passive" ? " · passive" : "";
  const symbol = type.upright ? (module.type === "battery" ? `translate(${w0 / 2 - 12} 100)` : module.type === "scope" ? "translate(8 6)" : module.type === "generator" ? `translate(${module.settings.left ? w0 - 24 : 3} 4)` : `translate(${module.settings.left ? w0 - 30 : 6} 6)`) : transistor ? "translate(46 6)" : `translate(${w0 - 14} -17)`;

  const grab = seated ? body(module) : `<rect class="hit" x="-4" y="-4" width="${w + 8}" height="${h + 8}" rx="8"/>`;
  // a colour of its own goes along as a variable, a light then also needs its own glow
  const lights = module.type === "led" || module.type === "display" || !!type.segments;
  const chosen = String(lights ? module.settings.color : module.settings.paint);
  const own = isHex(chosen) ? chosen : undefined;
  const light = lights ? ` ${own ? "own" : chosen}`
    : "paint" in type.settings ? ` ${module.type === "button" ? "cap" : "paint"}-${own ? "own" : chosen}` : "";
  const shade = type.chip || type.contacts || type.segments || ["scope", "supply", "battery", "generator", "meter"].includes(module.type) ? printShade(chosen) : "";
  const vars = !own ? [] : lights ? [`--lens:${own}`, `--rim:color-mix(in srgb, ${own} 55%, #000)`] : [`--paint:${own}`];
  // the colour of a channel goes to its trace, socket, switch and legend, with a sign that can be read on it
  if (module.type === "scope") for (const n of [1, 2]) {
    const set = String(module.settings[`trace${n}`]);
    const color = isHex(set) ? set : TRACE_COLORS[set];
    vars.push(`--ch${n}:${color}`, `--ink${n}:${brightness(color) < 120 ? "#fff" : "#1c1c1e"}`);
  }
  const tint = vars.length ? ` style="${vars.join(";")}"` : "";
  const glow = own && lights ? `<radialGradient id="halo-${module.id}"><stop offset="0" stop-color="${own}" stop-opacity=".9"/><stop offset="1" stop-color="${own}" stop-opacity="0"/></radialGradient>` : "";
  return `<g class="module${light}${shade}${seated ? " seated" : ""}${module.label ? " labelled" : ""}" data-id="${module.id}"${tint} transform="translate(${module.x * UNIT} ${module.y * UNIT})">
    ${glow}${grab}
    <g transform="scale(${k})">
    <g transform="${turn}">${artwork(module)}</g>
    ${face}
    ${type.chip || type.contacts || type.segments ? "" : `<path class="symbol" transform="${symbol} scale(.75)" d="${SYMBOLS[module.type]}"/>`}
    ${signs}
    </g>
    <path class="burn" d="M${w / 2 - 12} ${h / 2 - 12} l24 24 m0 -24 l-24 24"/>
    <text class="name" x="${w / 2}" y="${h + 20}">${escape(module.label ?? module.id)}${value}</text>
    ${pins}
    ${type.loads ? `<g class="caution" transform="translate(${w / 2 - 9} -24)"><path d="M9 0 L18 16 H0 Z"/><text x="9" y="13">!</text></g>` : ""}
    ${"size" in type.settings ? `<path class="resize" data-resize="${module.id}" d="M${w + 8} ${h - 8} V${h + 8} H${w - 8} Z"><title>Drag to resize</title></path>` : ""}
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
