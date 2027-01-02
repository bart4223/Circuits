import {
  EMPTY, WIRE_COLORS, colorName, addModule, bendWire, sizeWire, styleAll, WIRE_WIDTH, WIRE_WIDTHS, breadboardOf, circuitOf, colorWire, connect, findPin, moveModule, moveWire, removeModule,
  removeWire, riders, resizeModule, rotateModule, setLabel, setSetting, LABEL_LENGTH, sizeOf, type Board, type BoardModule,
} from "../core/board.ts";
import { check, stringify } from "../core/boardfile.ts";
import { CATALOG, CELLS, METER, MAX_HZ, RANGES, SIZES, TIMEBASES, VDIVS, WAVES, rangeLimits, rangeOf, meterValue, potSections, TRANSISTOR_LIMITS } from "../core/catalog.ts";
import { TRANSISTOR, transistorCurrents } from "../core/solver.ts";
import { e12 } from "../core/colorcode.ts";
import { GATE_KINDS, SEGMENTS } from "../core/chips.ts";
import { History } from "../core/history.ts";
import { BULBS, PAINTS, SOUNDS } from "../core/devices.ts";
import { speaker } from "./sound.ts";
import type { DarkMode, Host } from "../core/console.ts";
import { consoleView } from "./console.ts";
import { FORWARD_VOLTS, LED_COLORS, RED_LED, isHex, ledColor, TRACE_COLORS } from "../core/led.ts";
import { schematic } from "../core/schematic.ts";
import { schematicMarkup } from "./schematicview.ts";
import { schematicPanel } from "./schematicpanel.ts";
import type { Request } from "../core/protocol.ts";
import { SAMPLES } from "../core/samples.ts";
import type { State } from "../core/simulation.ts";
import { startEngine } from "./engine.ts";
import { saveText } from "./files.ts";
import { drawIcon } from "./icon.ts";
import { NAMES, UNIT, formatFarads, formatHz, formatOhms, formatSeconds, tracePoints, scopeLegend, knobAngle, moduleMarkup, wireMiddle, wirePath, KNOBS, type Knob } from "./view.ts";

const TICK = 50;
/** The voltages that are used most often. */
const PRESETS = [1.5, 3.3, 5, 9, 12, 24];
const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const svg = $<SVGSVGElement>("board");
const world = $<SVGGElement>("world");
const inspector = $("inspector");
const diagram = $("schematic");
/** The board the schematic was drawn from. */
let drawn: Board | undefined;

/** The schematic follows the board; which part is selected or broken is marked on it. */
function drawSchematic() {
  if (drawn !== board) {
    drawn = board;
    const layout = schematic(circuitOf(board));
    fillSchematic(layout.width, layout.height, schematicMarkup(layout, board.modules));
    diagram.classList.toggle("nothing", !layout.symbols.length && !layout.blocks.length);
  }
  const chosen = selected && "module" in selected ? selected.module : undefined;
  for (const part of diagram.querySelectorAll<SVGGElement>("[data-part]")) {
    part.classList.toggle("selected", part.dataset.part === chosen);
    part.classList.toggle("broken", !!state?.modules[part.dataset.part!]?.broken);
  }
}

const fillSchematic = schematicPanel(diagram, (id) => {
  selected = { module: id };
  draw();
});

let board: Board = SAMPLES[0].board;
let name = SAMPLES[0].name;
let history = new History({ board, name });
/** The circuit as last saved or loaded, to know whether something would get lost. */
let saved = stringify(board, name);
let selected: { module: string } | { wire: number } | undefined;
let state: State | undefined;
const view = { x: 20, y: 20, zoom: 1 };

// ---- simulation ----

const started = startEngine();

async function send(request: Request) {
  const response = await (await started).ask(request);
  if (response.type === "state") {
    state = response.state;
    live();
  }
}

/** Buttons kept down by a Shift-click. Like a press, not a setting of the board. */
const held = new Set<string>();
const load = (fresh = false) => {
  if (fresh) held.clear();
  send({ type: "load", circuit: circuitOf(board), fresh });
  // a new simulation knows nothing about the buttons that are kept down
  for (const id of held) if (board.modules.some((m) => m.id === id)) send({ type: "set", id, key: "pressed", value: true });
};

// ---- keeping ----

const STORED = "circuits.board";
const BASELINE = "circuits.saved";
const restore = $<HTMLInputElement>("restore");

/** Remembers the board in the browser for the next start. */
function keep() {
  try {
    localStorage.setItem(STORED, stringify(board, name));
    localStorage.setItem(BASELINE, saved);
  } catch { /* storage may be blocked */ }
}

function changed() {
  history.push({ board, name });
  keep();
  historyButtons();
}

function historyButtons() {
  $<HTMLButtonElement>("undo").disabled = !history.canUndo;
  $<HTMLButtonElement>("redo").disabled = !history.canRedo;
}

const status = (message: string) => ($("status").textContent = message);

// ---- editing ----

/** Takes over an edited board. `electric` tells whether the circuit changed, and not only its look. */
function commit(next: Board, electric = true) {
  if (next === board) return;
  board = next;
  changed();
  draw();
  if (electric) load();
}

function set(id: string, key: string, value: number | boolean | string) {
  board = setSetting(board, id, key, value);
  changed();
  draw();
  send({ type: "set", id, key, value });
}

function travel(next: { board: Board; name: string } | undefined) {
  if (!next) return;
  drop();
  ({ board, name } = next);
  selected = undefined;
  keep();
  draw();
  load(true);
}

function remove() {
  if (!selected) return;
  drop();
  const next = "module" in selected ? removeModule(board, selected.module) : removeWire(board, selected.wire);
  selected = undefined;
  commit(next);
}

// ---- drawing ----

function place() {
  world.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.zoom})`);
  const grid = $<SVGPatternElement>("grid");
  grid.setAttribute("patternTransform", `translate(${view.x} ${view.y}) scale(${view.zoom})`);
  $("zoom").textContent = `${Math.round(view.zoom * 100)} %`;
}

const at = (pin: string, on = board) => {
  const p = findPin(on, pin);
  return { x: p.x * UNIT, y: p.y * UNIT };
};

/** Below this a wire counts as without current. */
const FLOWING = 2e-5;
const audio = speaker();
let muted = false;

function drawWires(on = board) {
  $<SVGGElement>("wires").innerHTML = on.wires.map((wire, i) => {
    const d = wirePath(at(wire.from, on), at(wire.to, on), wire.bend);
    const active = selected && "wire" in selected && selected.wire === i ? " selected" : "";
    const width = `style="--w:${wire.width ?? WIRE_WIDTH}px"`;
    const look = isHex(wire.color) ? `style="--w:${wire.width ?? WIRE_WIDTH}px;stroke:${wire.color}"` : width;
    return `<path class="wire edge${active}" ${width} d="${d}"/><path class="wire ${colorName(wire.color)}${active}" ${look} data-wire="${i}" d="${d}"/><path class="flow" data-flow="${i}" ${width} d="${d}"/>`;
  }).join("");
  // the ends of a selected wire can be taken and plugged in elsewhere
  if (selected && "wire" in selected && on.wires[selected.wire]) {
    const wire = on.wires[selected.wire];
    for (const end of ["from", "to"] as const) {
      const { x, y } = at(wire[end], on);
      $<SVGGElement>("wires").insertAdjacentHTML("beforeend",
        `<circle class="end ${colorName(wire.color)}" style="${isHex(wire.color) ? `fill:${wire.color}` : ""}" data-end="${end}" data-pin="${wire[end]}" cx="${x}" cy="${y}" r="8"><title>Drag to another pin</title></circle>`);
    }
    const middle = wireMiddle(at(wire.from, on), at(wire.to, on), wire.bend);
    $<SVGGElement>("wires").insertAdjacentHTML("beforeend",
      `<circle class="bend" data-bend="${selected.wire}" cx="${middle.x}" cy="${middle.y}" r="6"><title>Drag to bend</title></circle>`);
  }
}

/** Only the modules, as `draw` does it. */
function drawModules() {
  // breadboards lie underneath what is plugged into them
  const order = [...board.modules].sort((a, b) => Number(!CATALOG[a.type].holes) - Number(!CATALOG[b.type].holes));
  $<SVGGElement>("modules").innerHTML = order.map((m) => moduleMarkup(m, !!breadboardOf(board, m))).join("");
  for (const id of held) world.querySelector(`[data-press="${id}"]`)?.classList.add("down", "held");
}

function drawBoard() {
  drawModules();
  drawWires();
  live();
}

function draw() {
  lit = "";
  if (selected && "module" in selected) {
    const id = selected.module;
    if (!board.modules.some((m) => m.id === id)) selected = undefined;
  }
  drawModules();
  drawWires();
  historyButtons();
  $("empty").hidden = board.modules.length > 0;
  inspect();
  live();
}

/** Shows what the simulation says, without building anything anew. */
function live() {
  drawSchematic();
  for (const element of world.querySelectorAll<SVGGElement>(".module")) {
    const module = board.modules.find((m) => m.id === element.dataset.id);
    if (!module) continue;
    const s = state?.modules[module.id];
    element.classList.toggle("selected", !!selected && "module" in selected && selected.module === module.id);
    element.classList.toggle("broken", !!s?.broken);
    element.style.setProperty("--heat", String(s?.heat ?? 0));
    element.classList.toggle("hot", (s?.heat ?? 0) > 0.02);
    element.classList.toggle("overloaded", !!s?.overload);
    if (module.type === "lamp") element.style.setProperty("--glow", String(Math.min(1, (s?.glow ?? 0) ** 1.5)));
    if (module.type === "buzzer" || module.type === "speaker") element.classList.toggle("sounding", !paused && (s?.sound?.level ?? 0) > 0.02);
    if (module.type === "motor") {
      const rotor = element.querySelector<SVGGElement>(".rotor")!;
      rotor.setAttribute("transform", `rotate(${s?.angle ?? 0} ${rotor.dataset.center})`);
    }
    if (module.type === "led") {
      // brightness grows quickly at small currents, as the eye sees it
      const glow = Math.min(1, Math.sqrt(Math.max(0, s?.average ?? s?.current ?? 0) / RED_LED.maxCurrent));
      element.style.setProperty("--glow", String(glow));
    }
    if (CATALOG[module.type].segments) {
      element.querySelectorAll<SVGGElement>(".cell").forEach((cell, i) => {
        cell.style.setProperty("--glow", String(Math.min(1, Math.sqrt(Math.max(0, s?.glows?.[i] ?? 0) / 0.008))));
        cell.classList.toggle("burnt", !!s?.burnt?.[i]);
      });
    }
    if (module.type === "display") {
      element.querySelectorAll<SVGPathElement>(".seg").forEach((segment, i) => {
        segment.style.opacity = String(Math.min(1, Math.sqrt(Math.max(0, s?.glows?.[i] ?? 0) / 0.008)));
      });
    }
    if (module.type === "supply") {
      const [display, second] = element.querySelectorAll(".display");
      const volts = s && module.settings.on ? Math.abs(s.volts[0] - s.volts[1]) : 0;
      display.textContent = module.settings.on ? `${volts.toFixed(2)} V` : "off";
      // when off it shows what is set
      second.textContent = !module.settings.on ? `${module.settings.volts} V set`
        : s?.limited ? `CC ${format(s.current, "A")}` : format(s?.current ?? 0, "A");
      element.classList.toggle("on", !!module.settings.on);
      element.classList.toggle("limited", !!module.settings.on && !!s?.limited);
    }
    if (module.type === "meter") element.querySelector(".display")!.textContent = metered(module);
    if (module.type === "generator") {
      const [display, second] = element.querySelectorAll(".display");
      const { hz, amplitude, offset, on } = module.settings;
      display.textContent = on ? formatHz(Number(hz)) : "off";
      second.textContent = `±${amplitude} V ${Number(offset) < 0 ? "−" : "+"} ${Math.abs(Number(offset))} V`;
      element.classList.toggle("on", !!on);
    }
    if (module.type === "scope") {
      element.querySelector(".legend")!.innerHTML = scopeLegend(module.settings);
      element.querySelectorAll(".trace").forEach((line, i) => {
        const shown = module.settings[`on${i + 1}`] ? s?.trace?.[i] ?? [] : [];
        line.setAttribute("points", tracePoints(shown, Number(module.settings[`vdiv${i + 1}`])));
      });
    }
  }
  // in slow motion a tone sounds lower
  audio.play(board.modules.flatMap((m) => {
    const sound = state?.modules[m.id]?.sound;
    return sound ? [{ id: m.id, voice: sound.voice, wave: sound.wave, hz: sound.hz * speed(), level: muted || paused || document.hidden ? 0 : sound.level }] : [];
  }));
  const time = state?.time ?? 0;
  const rate = state?.rate ?? 1;
  // fast signals need so many steps that the time slows down by itself
  $("time").textContent = `${time >= 1 ? `${time.toFixed(speed() < 0.05 ? 4 : 1)} s` : formatSeconds(Number(time.toPrecision(3)))}${rate < speed() * 0.9 ? ` · 1/${Math.round(1 / rate)}` : ""}`;
  const warnings = state?.warnings.join(" · ") ?? "";
  if ($("warnings").textContent !== warnings) $("warnings").textContent = warnings;
  readings();
}

/** A number with its unit and a fitting prefix. */
function format(value: number, unit: string): string {
  const size = Math.abs(value);
  const [factor, prefix] = size >= 1e6 ? [1e-6, "M"] : size >= 1000 ? [1e-3, "k"] : size >= 1 || size < 5e-7 ? [1, ""] : size >= 1e-3 ? [1e3, "m"] : [1e6, "µ"];
  return `${Number((value * factor).toFixed(size < 5e-7 ? 0 : 3)).toPrecision(4)} ${prefix}${unit}`;
}

/** What the display of a multimeter says. */
function metered(module: BoardModule): string {
  const s = state?.modules[module.id];
  if (s?.broken) return "FUSE";
  if (!s) return "";
  const mode = String(module.settings.mode);
  const value = meterValue(mode, s.volts[0] - s.volts[1], s.current);
  if (mode !== "ohms") return format(value, mode === "volts" ? "V" : "A");
  if (value === Infinity) return "OL";
  // a voltage from outside drives the current backwards or beyond the test voltage
  const outside = s.current < 0 || s.volts[0] - s.volts[1] < -0.001 || s.volts[0] - s.volts[1] > METER.testVolts + 0.001;
  return outside ? "Err" : format(value, "Ω");
}

/** Turns a knob without drawing anything anew. The caller tells the history when it is done. */
function turn(id: string, key: Knob, value: number) {
  // between two clicks of a stepped knob nothing happens, and a scope keeps its picture
  if (board.modules.find((m) => m.id === id)?.settings[key] === value) return;
  board = setSetting(board, id, key, value);
  const dial = world.querySelector<SVGGElement>(`.module[data-id="${id}"] .knob[data-knob="${key}"]`);
  dial?.setAttribute("transform", `rotate(${knobAngle(key, value)} ${dial.dataset.center})`);
  const input = document.getElementById(key) as HTMLInputElement | null;
  if (input && selected && "module" in selected && selected.module === id) input.value = String(Number((value * Number(input.dataset.scale ?? 1)).toPrecision(4)));
  if (key === "volts" && selected && "module" in selected && selected.module === id) {
    for (const preset of inspector.querySelectorAll<HTMLButtonElement>("[data-volts]")) {
      preset.setAttribute("aria-pressed", String(Number(preset.dataset.volts) === value));
    }
  }
  send({ type: "set", id, key, value });
}

/** Keeps the number and changes the unit: 100 Hz becomes 100 kHz. */
function setRange(id: string, range: number) {
  const hz = Number(board.modules.find((m) => m.id === id)!.settings.hz);
  set(id, "hz", Math.min(MAX_HZ, (hz / rangeOf(hz)) * range));
}

// ---- inspector ----

/** The colour wheel next to the usual colours. */
function colorWheel(what: "wire" | "color" | "paint" | "trace1" | "trace2", value: number | string): string {
  const own = isHex(value);
  return `<label class="swatch pick${own ? " chosen" : ""}" style="--own:${own ? value : "transparent"}" title="Any colour"><input type="color" data-pick="${what}" value="${own ? value : "#808080"}" aria-label="Any colour"></label>`;
}

/**
 * While the colour is being chosen only the board is drawn anew, the panel stays: rebuilding it
 * would close the colour window of the system.
 */
function bindPicker() {
  for (const input of inspector.querySelectorAll<HTMLInputElement>("[data-pick]")) bindWheel(input);
}

function bindWheel(input: HTMLInputElement) {
  const what = input.dataset.pick!;
  const apply = () => {
    if (!selected) return false;
    const color = input.value.toLowerCase();
    if ("wire" in selected) board = colorWire(board, selected.wire, color);
    else board = setSetting(board, selected.module, what, color);
    input.parentElement!.classList.add("chosen");
    input.parentElement!.style.setProperty("--own", color);
    for (const swatch of input.closest(".row")!.querySelectorAll("button.swatch")) swatch.setAttribute("aria-pressed", "false");
    drawBoard();
    return true;
  };
  input.addEventListener("input", apply);
  input.addEventListener("change", () => {
    if (!apply()) return;
    changed();
    // the colour of an LED decides its voltage
    if (what === "color" && selected && "module" in selected) send({ type: "set", id: selected.module, key: what, value: input.value.toLowerCase() });
  });
}

function inspect() {
  inspector.hidden = !selected;
  if (!selected) return;
  if ("wire" in selected) {
    const wire = board.wires[selected.wire];
    const swatches = WIRE_COLORS.map((color, i) =>
      `<button class="swatch ${color}" data-color="${i}" aria-label="${color}" aria-pressed="${wire.color === i}"></button>`).join("");
    inspector.innerHTML = `<h2>Wire</h2><p>${wire.from} → ${wire.to}</p><p class="muted">Drag one of its ends to another pin, or its middle to bend it.</p><div class="row">${swatches}${colorWheel("wire", wire.color)}</div>
      <label class="row">Thickness <input type="range" id="width" min="${WIRE_WIDTHS[0]}" max="${WIRE_WIDTHS[1]}" value="${wire.width ?? WIRE_WIDTH}"></label>
      <div class="row"><button data-shape="straight">Straight</button><button data-shape="hang">Hanging</button><button data-shape="all" title="Give all wires this shape and thickness">All like this</button></div>
      <div class="row"><button data-do="remove">Delete</button></div>`;
    bindPicker();
    // redraws only the wires while the slider moves, Undo gets one step when it is let go
    const index = selected.wire;
    $("width").addEventListener("input", (e) => {
      board = sizeWire(board, index, Number((e.target as HTMLInputElement).value));
      drawWires();
    });
    $("width").addEventListener("change", changed);
    return;
  }
  const id = selected.module;
  const module = board.modules.find((m) => m.id === id)!;
  let settings = "";
  if (module.type === "resistor") {
    const options = e12(10, 1e6).map((v) => `<option value="${v}"${v === module.settings.ohms ? " selected" : ""}>${formatOhms(v)}</option>`).join("");
    settings = `<label class="row">Value <select id="value">${options}</select></label><p class="muted">Rated for ${module.settings.watts} W</p>`;
  }
  if (module.type === "pot") {
    const options = [100, 470, 1000, 4700, 10000, 47000, 100000, 1e6];
    if (!options.includes(Number(module.settings.ohms))) options.push(Number(module.settings.ohms));
    settings = `<label class="row">Value <select id="value">${options.sort((a, b) => a - b).map((v) => `<option value="${v}"${v === module.settings.ohms ? " selected" : ""}>${formatOhms(v)}</option>`).join("")}</select></label>
      <label class="row">Turn <input type="range" id="position" min="0" max="100" value="${module.settings.position}"></label>
      <p class="muted">Rated for ${module.settings.watts} W, the middle pin is the wiper</p>`;
  }
  const colors = () => LED_COLORS.map((c) =>
    `<button class="swatch ${c}" data-light="${c}" aria-label="${c}" title="${c}" aria-pressed="${c === module.settings.color}"></button>`).join("") + colorWheel("color", module.settings.color as string);
  if (module.type === "led") {
    const color = ledColor(module.settings.color);
    settings = `<div class="row">${colors()}</div><p class="muted">About ${FORWARD_VOLTS[color].toFixed(1)} V at 20 mA, at most 30 mA, ${module.settings.reverseVolts} V reverse</p>`;
  }
  if (module.type === "ldr") {
    settings = `<label class="row">Light <input type="range" id="light" min="0" max="100" value="${module.settings.light}"> %</label>
      <p class="muted">About 1 MΩ in the dark, 200 Ω in bright light</p>`;
  }
  if (module.type === "diode") settings = `<p class="muted">Silicon diode like the 1N4148: about 0.7 V forwards, at most 200 mA, ${module.settings.reverseVolts} V reverse. The ring marks the cathode.</p>`;
  if (module.type === "npn" || module.type === "pnp") {
    const limits = TRANSISTOR_LIMITS;
    settings = `<p class="muted">C collector, B base, E emitter. Current gain ${TRANSISTOR.forward}, at most ${limits.amps * 1000} mA, ${limits.watts} W and ${limits.reverseBaseVolts} V backwards at the base. ${module.type === "npn" ? "A current into the base lets current flow from C to E." : "A current out of the base lets current flow from E to C."}</p>`;
  }
  if (module.type === "supply") {
    settings = `<label class="row"><input type="checkbox" id="on"${module.settings.on ? " checked" : ""}> On</label>
      <label class="row">Voltage <input type="number" id="volts" min="0" max="30" step="0.1" value="${module.settings.volts}"> V</label>
      <div class="row presets">${PRESETS.map((v) => `<button data-volts="${v}" aria-pressed="${v === module.settings.volts}">${v} V</button>`).join("")}</div>
      <label class="row">Limit <input type="number" id="limit" min="1" max="3000" step="1" data-scale="1000" value="${Number(module.settings.limit) * 1000}"> mA</label>
      <p class="muted">At the limit (CC) the voltage drops. Inside ${module.settings.ohms} Ω</p>`;
  }
  const select = (key: string, values: (number | string)[], text: (v: number | string) => string) =>
    `<select id="${key}" data-setting="${key}">${values.map((v) => `<option value="${v}"${v === module.settings[key] ? " selected" : ""}>${text(v)}</option>`).join("")}</select>`;
  const number = (key: string, min: number, max: number) =>
    `<input type="number" id="${key}" min="${min}" max="${max}" step="0.1" value="${module.settings[key]}">`;
  if (module.type === "capacitor") {
    const values = [1e-7, 1e-6, 1e-5, 4.7e-5, 1e-4, 4.7e-4, 1e-3];
    if (!values.includes(Number(module.settings.farads))) values.push(Number(module.settings.farads));
    settings = `<label class="row">Value ${select("farads", values.sort((a, b) => a - b), (v) => formatFarads(Number(v)))}</label>
      <p class="muted">Rated for ${module.settings.rating} V. From 1 µF it has a plus and a minus side.</p>`;
  }
  if (module.type === "switch") settings = `<label class="row"><input type="checkbox" id="closed"${module.settings.closed ? " checked" : ""}> Closed</label>`;
  const segments = CATALOG[module.type].segments;
  if (segments) {
    settings = `<div class="row">${colors()}</div><p class="muted">${segments} LEDs, each with its own anode and cathode. Like every LED they need their current limited, at most 30 mA each.</p>`;
  }
  const contacts = CATALOG[module.type].contacts;
  if (contacts) {
    settings = `<div class="row">On ${Array.from({ length: contacts }, (_, i) => `<label><input type="checkbox" data-contact="s${i + 1}"${module.settings[`s${i + 1}`] ? " checked" : ""}>${i + 1}</label>`).join(" ")}</div>
      <p class="muted">Every lever closes its own two pins, a1 to b1 and so on, up to 100 mA.</p>`;
  }
  if (module.type === "lamp") {
    settings = `<label class="row">Bulb ${select("bulb", Object.keys(BULBS), (v) => BULBS[v as keyof typeof BULBS].name)}</label>
      <p class="muted">Cold it takes far more current than when it glows.</p>`;
  }
  if (module.type === "buzzer") {
    settings = `<label class="row">Type ${select("sound", SOUNDS, String)}</label>
      <p class="muted">${module.settings.sound === "active" ? "Sounds on its own from about 2 V, plus to plus." : "Sounds with the frequency of its signal, from a generator or a 555."}</p>`;
  }
  if (module.type === "speaker") settings = `<p class="muted">8 Ω, 1 W. It sounds as its signal does. A direct voltage only heats it, put a capacitor in front.</p>`;
  if (module.type === "motor") {
    settings = `<label class="row">Load <input type="range" id="brake" min="0" max="100" value="${module.settings.load}"> %</label>
      <p class="muted">A 6 V motor. The more it has to move, the more current it takes; blocked it gets hot.</p>`;
  }
  if (module.type === "button") settings = `<p class="muted">Closed as long as you hold the cap on the board.</p>`;
  if (module.type === "generator") {
    const range = rangeOf(Number(module.settings.hz));
    settings = `<label class="row"><input type="checkbox" id="on"${module.settings.on ? " checked" : ""}> On</label>
      <label class="row">Wave ${select("wave", WAVES, String)}</label>
      <label class="row">Frequency <input type="number" id="hz" min="${rangeLimits(range)[0]}" max="${rangeLimits(range)[1]}" step="0.1" data-scale="${1 / range}" value="${Number((Number(module.settings.hz) / range).toPrecision(4))}">
        <select id="range" aria-label="Unit">${RANGES.map((r, i) => `<option value="${r}"${r === range ? " selected" : ""}>${["Hz", "kHz", "MHz"][i]}</option>`).join("")}</select></label>
      <label class="row">Amplitude ${number("amplitude", 0, 10)} V</label>
      <label class="row">Offset ${number("offset", -10, 10)} V</label><p class="muted">Inside 50 Ω</p>`;
  }
  if (module.type === "scope") {
    settings = `<label class="row">Time ${select("timebase", TIMEBASES, (v) => formatSeconds(Number(v)))} /div</label>
      <label class="row">CH1 ${select("vdiv1", VDIVS, String)} V/div</label>
      <label class="row">CH2 ${select("vdiv2", VDIVS, String)} V/div</label>
      <p class="muted">Both channels are measured against GND.</p>`;
  }
  if (module.type === "battery") {
    settings = `<label class="row">Type <select id="cell">${Object.entries(CELLS).map(([key, c]) => `<option value="${key}"${key === module.settings.cell ? " selected" : ""}>${c.name}</option>`).join("")}</select></label>
      <p class="muted">No current limit: more than ${CELLS[module.settings.cell as keyof typeof CELLS].amps} A damages it. It does not run down.</p>`;
  }
  if (module.type === "meter") {
    settings = `<p class="muted">Wire COM and VΩA to what you want to measure. <b>V</b> across a part, <b>A</b> in series (fuse ${METER.fuseAmps * 1000} mA), <b>Ω</b> on a part without power.</p>`;
  }
  const info = CATALOG[module.type].chip;
  if (info) {
    settings = `<p class="muted">${info.help}</p>`;
    if (module.type === "display") {
      settings += `<div class="row">${colors()}</div><p class="muted">About ${FORWARD_VOLTS[ledColor(module.settings.color)].toFixed(1)} V per segment at 20 mA</p>`;
    }
    if (module.type === "gate") settings += `<label class="row">Function ${select("kind", Object.keys(GATE_KINDS), (v) => `74HC${v} ${GATE_KINDS[String(v)].name}`)}</label>`;
  }
  const holes = !!CATALOG[module.type].holes;
  if (holes) settings = `<p class="muted">The five holes of a column are connected, above and below the trough separately. The rails + and − are connected along their whole length.</p>`;
  if ("paint" in CATALOG[module.type].settings) {
    settings += `<div class="row">${PAINTS.map((c) => `<button class="swatch ${c}" data-paint="${c}" aria-label="${c}" title="${c}" aria-pressed="${c === module.settings.paint}"></button>`).join("")}${colorWheel("paint", module.settings.paint as string)}</div>`;
  }
  if (module.type === "scope") {
    for (const n of [1, 2]) {
      const key = `trace${n}` as "trace1" | "trace2";
      settings += `<div class="row">CH${n} ${Object.entries(TRACE_COLORS).map(([c, hex]) => `<button class="swatch" style="background:${hex}" data-trace="${key} ${c}" aria-label="CH${n} ${c}" title="${c}" aria-pressed="${c === module.settings[key]}"></button>`).join("")}${colorWheel(key, module.settings[key] as string)}</div>`;
    }
  }
  if ("size" in CATALOG[module.type].settings) {
    settings += `<label class="row">Size <select id="size">${SIZES.map((v) => `<option value="${v}"${v === module.settings.size ? " selected" : ""}>${v * 100} %</option>`).join("")}</select></label>`;
  }
  const base = breadboardOf(board, module);
  if (base) settings += `<p class="muted">Plugged into ${base.id}</p>`;
  inspector.innerHTML = `<h2>${NAMES[module.type]} ${module.id}</h2>
    <label class="row">Name <input id="label" maxlength="${LABEL_LENGTH}" size="16" placeholder="${module.id}"></label>${settings}<dl id="readings"></dl>
    ${"swapped" in CATALOG[module.type].settings ? `<div class="row"><button data-do="swap" title="Let the two sockets trade places">⇄ Swap ${module.type === "scope" ? "CH1 and CH2" : "sockets"}</button>${"left" in CATALOG[module.type].settings ? `<button data-do="side">${module.type === "scope" ? "GND" : "Sockets"} ${module.settings.left ? "right" : "left"}</button>` : ""}</div>` : ""}
    <div class="row">${holes || CATALOG[module.type].upright ? "" : '<button data-do="rotate">Rotate</button>'}<button data-do="remove">Delete</button><button data-do="replace" id="replace" hidden>Replace</button></div>`;
  const label = $<HTMLInputElement>("label");
  label.value = module.label ?? "";
  label.addEventListener("change", () => commit(setLabel(board, id, label.value), false));
  label.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === "Escape") svg.focus();
  });
  $("value")?.addEventListener("change", (e) => set(id, "ohms", Number((e.target as HTMLSelectElement).value)));
  // while the slider moves only the knob is redrawn, and Undo gets one step when it is let go
  $("position")?.addEventListener("input", (e) => {
    turn(id, "position", Number((e.target as HTMLInputElement).value));
  });
  $("position")?.addEventListener("change", changed);
  $("light")?.addEventListener("input", (e) => {
    const value = Number((e.target as HTMLInputElement).value);
    board = setSetting(board, id, "light", value);
    const name = world.querySelector(`.module[data-id="${id}"] .name`);
    if (name) name.textContent = `${board.modules.find((m) => m.id === id)!.label ?? id} · ${value} % light`;
    send({ type: "set", id, key: "light", value });
  });
  $("light")?.addEventListener("change", changed);
  $("brake")?.addEventListener("input", (e) => {
    const value = Number((e.target as HTMLInputElement).value);
    board = setSetting(board, id, "load", value);
    const name = world.querySelector(`.module[data-id="${id}"] .name`);
    if (name) name.textContent = `${board.modules.find((m) => m.id === id)!.label ?? id}${value ? ` · ${value} % load` : ""}`;
    send({ type: "set", id, key: "load", value });
  });
  bindPicker();
  $("brake")?.addEventListener("change", changed);
  for (const choice of inspector.querySelectorAll<HTMLSelectElement>("[data-setting]")) {
    const key = choice.dataset.setting!;
    choice.addEventListener("change", () => set(id, key, ["wave", "kind", "bulb", "sound"].includes(key) ? choice.value : Number(choice.value)));
  }
  // only the drawing changes, the circuit stays the same
  $("size")?.addEventListener("change", (e) => commit(resizeModule(board, id, Number((e.target as HTMLSelectElement).value)), false));
  $("range")?.addEventListener("change", (e) => setRange(id, Number((e.target as HTMLSelectElement).value)));
  for (const box of inspector.querySelectorAll<HTMLInputElement>("[data-contact]")) {
    box.addEventListener("change", () => set(id, box.dataset.contact!, box.checked));
  }
  $("closed")?.addEventListener("change", (e) => set(id, "closed", (e.target as HTMLInputElement).checked));
  $("offset")?.addEventListener("change", (e) => {
    const value = Math.min(10, Math.max(-10, Number((e.target as HTMLInputElement).value) || 0));
    (e.target as HTMLInputElement).value = String(value);
    set(id, "offset", value);
  });
  for (const key of ["volts", "limit", "hz", "amplitude"]) {
    $(key)?.addEventListener("change", (e) => {
      const input = e.target as HTMLInputElement;
      const scale = Number(input.dataset.scale ?? 1);
      const value = Math.min(Number(input.max), Math.max(Number(input.min), Number(input.value) || 0));
      input.value = String(value);
      turn(id, key as Knob, value / scale);
      changed();
    });
  }
  $("cell")?.addEventListener("change", (e) => {
    set(id, "cell", (e.target as HTMLSelectElement).value);
  });
  $("on")?.addEventListener("change", (e) => set(id, "on", (e.target as HTMLInputElement).checked));
}

function readings() {
  if (!selected || !("module" in selected)) return;
  const id = selected.module;
  const module = board.modules.find((m) => m.id === id);
  const s = state?.modules[id];
  const list = $("readings");
  if (!module || !s || !list || CATALOG[module.type].holes) return;
  const rows: [string, string][] = [];
  const info = CATALOG[module.type].chip;
  if (module.type === "ground") rows.push(["Voltage", "0 V"]);
  else if (info) {
    if (module.type === "display") rows.push(...SEGMENTS.map((name, i): [string, string] => [`Segment ${name}`, `${((s.glows?.[i] ?? 0) * 1000).toFixed(1)} mA`]));
    // by the numbers on the package, the voltages against 0 V; the help is shown on pointing at a name
    else rows.push(...info.pins.map((pin, i): [string, string] => [`<span title="${pin.help}">${i + 1} ${pin.print}</span>`, `${s.volts[i].toFixed(2)} V`]));
    rows.push(...(s.rows ?? []), ["Heat", s.broken ? `burnt out (${s.broken})` : `${Math.round(s.heat * 100)} %`]);
  }
  else if (CATALOG[module.type].segments) {
    const count = CATALOG[module.type].segments!;
    for (let i = 0; i < count; i++) rows.push([`Segment ${i + 1}`, s.burnt?.[i] ? "burnt out" : `${((s.glows?.[i] ?? 0) * 1000).toFixed(1)} mA`]);
    rows.push(["Heat", `${Math.round(s.heat * 100)} %`]);
  }
  else if (CATALOG[module.type].contacts) {
    const count = CATALOG[module.type].contacts!;
    for (let i = 0; i < count; i++) rows.push([`${i + 1} ${module.settings[`s${i + 1}`] ? "on" : "off"}`, `${s.volts[i].toFixed(2)} V – ${s.volts[count + i].toFixed(2)} V`]);
    rows.push(["Heat", s.broken ? `burnt out (${s.broken})` : `${Math.round(s.heat * 100)} %`]);
  }
  else if (module.type === "scope") rows.push(["CH1", `${(s.volts[0] - s.volts[2]).toFixed(3)} V`], ["CH2", `${(s.volts[1] - s.volts[2]).toFixed(3)} V`]);
  else if (module.type === "meter") rows.push(["Reading", metered(module)], ["Fuse", s.broken ? "blown" : "ok"]);
  else if (module.type === "npn" || module.type === "pnp") {
    const [c, e, b] = s.volts;
    const { collector, base } = transistorCurrents(module.type === "npn" ? 1 : -1, c, b, e);
    rows.push(["U C–E", `${(c - e).toFixed(3)} V`], ["U B–E", `${(b - e).toFixed(3)} V`],
      ["Collector", `${(collector * 1000).toFixed(2)} mA`], ["Base", `${(base * 1000).toFixed(3)} mA`],
      ["Heat", s.broken ? `burnt out (${s.broken})` : `${Math.round(s.heat * 100)} %`]);
  }
  else if (module.type === "pot") {
    const [first, second] = potSections(Number(module.settings.ohms), Number(module.settings.position));
    const ohms = (v: number) => formatOhms(Math.round(v));
    rows.push(["a to wiper", ohms(first)], ["wiper to b", ohms(second)], ["Voltage", `${(s.volts[0] - s.volts[1]).toFixed(3)} V`],
      ["Current", `${(s.current * 1000).toFixed(2)} mA`], ["Heat", s.broken ? `burnt out (${s.broken})` : `${Math.round(s.heat * 100)} %`]);
  }
  else {
    rows.push(["Voltage", `${(s.volts[0] - s.volts[1]).toFixed(3)} V`], ["Current", `${(s.current * 1000).toFixed(2)} mA`]);
    if (module.type === "motor") rows.push(["Speed", `${Math.round((s.speed ?? 0) * 100)} %`]);
    if (module.type === "buzzer" || module.type === "speaker") rows.push(["Tone", s.sound && s.sound.level > 0.02 ? formatHz(Math.round(s.sound.hz)) : "silent"]);
    if (CATALOG[module.type].loads) rows.push(["Heat", s.broken ? `burnt out (${s.broken})` : `${Math.round(s.heat * 100)} %`]);
  }
  const html = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  if (list.innerHTML !== html) list.innerHTML = html;
  $("replace").hidden = !s.broken && !s.burnt?.some(Boolean);
}

inspector.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button || !selected) return;
  if (button.dataset.volts && "module" in selected) {
    const volts = Number(button.dataset.volts);
    if (board.modules.find((m) => m.id === (selected as { module: string }).module)?.settings.volts === volts) return;
    turn(selected.module, "volts", volts);
    changed();
  }
  else if (button.dataset.shape && "wire" in selected) {
    const { wire } = selected;
    const shape = button.dataset.shape;
    commit(shape === "all" ? styleAll(board, wire) : bendWire(board, wire, shape === "straight" ? [0, 0] : undefined), false);
  }
  else if ((button.dataset.do === "swap" || button.dataset.do === "side") && "module" in selected) {
    const { module: id } = selected;
    const key = button.dataset.do === "swap" ? "swapped" : "left";
    // only the drawing changes, the circuit stays the same
    commit(setSetting(board, id, key, !board.modules.find((m) => m.id === id)!.settings[key]), false);
  }
  else if (button.dataset.do === "remove") remove();
  else if (button.dataset.light && "module" in selected) {
    set(selected.module, "color", button.dataset.light);
  }
  else if (button.dataset.paint && "module" in selected) {
    // only the drawing changes, the circuit stays the same
    commit(setSetting(board, selected.module, "paint", button.dataset.paint), false);
  }
  else if (button.dataset.trace && "module" in selected) {
    const [key, color] = button.dataset.trace.split(" ");
    commit(setSetting(board, selected.module, key, color), false);
  }
  else if (button.dataset.do === "rotate" && "module" in selected) commit(rotateModule(board, selected.module));
  else if (button.dataset.do === "replace" && "module" in selected) send({ type: "replace", id: selected.module });
  else if (button.dataset.color && "wire" in selected) commit(colorWire(board, selected.wire, Number(button.dataset.color)), false);
});

// ---- pointer ----

type Drag =
  | { kind: "pan"; x: number; y: number; moved: boolean }
  | { kind: "module"; module: BoardModule; x: number; y: number; to: { x: number; y: number } }
  | { kind: "wire"; from: string; moved: boolean; origin: string }
  | { kind: "bend"; index: number; before: Board }
  | { kind: "resize"; module: BoardModule; before: Board }
  | { kind: "knob"; id: string; key: Knob; center: { x: number; y: number }; angle: number; turned: number; start: number };

let drag: Drag | undefined;
/** The pin of a wire that was started by a click. */
let pending: string | undefined;
/** Set while the wire in the hand is an existing one with one end pulled out. */
let carried: { index: number; end: "from" | "to" } | undefined;

/** Lets go of a wire, without changing anything. */
function drop() {
  pending = undefined;
  carried = undefined;
  preview();
}

const local = (event: { clientX: number; clientY: number }) => {
  const box = svg.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
};
/** Degrees clockwise from twelve o'clock. */
const bearing = (event: PointerEvent, center: { x: number; y: number }) =>
  (Math.atan2(event.clientX - center.x, center.y - event.clientY) * 180) / Math.PI;

const inWorld = (p: { x: number; y: number }) => ({ x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom });

function preview(end?: { x: number; y: number }) {
  const from = drag?.kind === "wire" ? drag.from : pending;
  $<SVGPathElement>("loose").setAttribute("d", from && end ? wirePath(at(from), end) : "");
  for (const pin of world.querySelectorAll<SVGElement>(".pin")) pin.classList.toggle("from", pin.dataset.pin === from);
  for (const wire of world.querySelectorAll<SVGElement>(".wire, .end")) {
    const own = wire.classList.contains("end") || (wire.classList.contains("edge")
      ? (wire.nextElementSibling as SVGElement).dataset.wire : wire.dataset.wire) === String(carried?.index);
    wire.classList.toggle("carried", !!carried && !!from && own);
  }
}

function finishWire(from: string, to: string) {
  const moving = carried;
  drag = undefined;
  drop();
  commit(moving ? moveWire(board, moving.index, moving.end, to) : connect(board, from, to));
}

svg.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  const target = event.target as SVGElement;
  svg.focus();
  const pin = target.closest<SVGElement>("[data-pin]")?.dataset.pin;
  if (pin) {
    if (pending && pending !== pin) return finishWire(pending, pin);
    pending = undefined;
    carried = undefined;
    const end = target.dataset.end as "from" | "to" | undefined;
    let from = pin;
    if (end && selected && "wire" in selected) {
      carried = { index: selected.wire, end };
      from = board.wires[selected.wire][end === "from" ? "to" : "from"];
    }
    drag = { kind: "wire", from, origin: pin, moved: false };
    svg.setPointerCapture(event.pointerId);
    return preview(at(pin));
  }
  drop();
  const power = target.closest<SVGElement>("[data-power]")?.dataset.power;
  if (power) return set(power, "on", !board.modules.find((m) => m.id === power)!.settings.on);
  const channel = target.closest<SVGElement>("[data-channel]")?.dataset.channel;
  if (channel) {
    const [scope, key] = channel.split(" ");
    selected = { module: scope };
    return set(scope, key, !board.modules.find((m) => m.id === scope)!.settings[key]);
  }
  const lever = target.closest<SVGElement>("[data-lever]")?.dataset.lever;
  if (lever) {
    const [dip, key] = lever.split(" ");
    selected = { module: dip };
    return set(dip, key, !board.modules.find((m) => m.id === dip)!.settings[key]);
  }
  const toggle = target.closest<SVGElement>("[data-toggle]")?.dataset.toggle;
  if (toggle) {
    selected = { module: toggle };
    return set(toggle, "closed", !board.modules.find((m) => m.id === toggle)!.settings.closed);
  }
  const press = target.closest<SVGElement>("[data-press]");
  if (press) {
    // not a setting of the board: nothing to undo or to save
    const id = press.dataset.press!;
    if (held.delete(id)) {
      press.classList.remove("down", "held");
      send({ type: "set", id, key: "pressed", value: false });
      return;
    }
    // with Shift the button stays down, so that a second one can be pressed
    if (event.shiftKey) {
      held.add(id);
      press.classList.add("down", "held");
    } else {
      pressed = id;
      press.classList.add("down");
    }
    send({ type: "set", id, key: "pressed", value: true });
    return;
  }
  const shape = target.closest<SVGElement>("[data-wave]");
  if (shape) {
    const generator = shape.closest<SVGElement>(".module")!.dataset.id!;
    selected = { module: generator };
    return set(generator, "wave", shape.dataset.wave!);
  }
  const range = target.closest<SVGElement>("[data-range]");
  if (range) {
    const generator = range.closest<SVGElement>(".module")!.dataset.id!;
    selected = { module: generator };
    return setRange(generator, Number(range.dataset.range));
  }
  const mode = target.closest<SVGElement>("[data-mode]");
  if (mode) {
    const meter = mode.closest<SVGElement>(".module")!.dataset.id!;
    selected = { module: meter };
    return set(meter, "mode", mode.dataset.mode!);
  }

  const corner = target.dataset.resize;
  if (corner) {
    drag = { kind: "resize", module: board.modules.find((m) => m.id === corner)!, before: board };
    return svg.setPointerCapture(event.pointerId);
  }
  const bend = target.dataset.bend;
  if (bend !== undefined) {
    drag = { kind: "bend", index: Number(bend), before: board };
    return svg.setPointerCapture(event.pointerId);
  }
  const wire = target.dataset.wire;
  if (wire !== undefined) {
    selected = { wire: Number(wire) };
    return draw();
  }
  const id = target.closest<SVGElement>(".module")?.dataset.id;
  const start = local(event);
  svg.setPointerCapture(event.pointerId);
  const knob = target.closest<SVGElement>(".knob");
  if (id && knob) {
    const box = knob.querySelector("circle")!.getBoundingClientRect();
    const center = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const key = knob.dataset.knob as Knob;
    const value = Number(board.modules.find((m) => m.id === id)!.settings[key]);
    selected = { module: id };
    drag = { kind: "knob", id, key, center, angle: bearing(event, center), turned: Math.min(1, KNOBS[key].toTurn(value)), start: value };
    drawWires();
    inspect();
    live();
  } else if (id) {
    const module = board.modules.find((m) => m.id === id)!;
    selected = { module: id };
    drag = { kind: "module", module, x: start.x, y: start.y, to: { x: module.x, y: module.y } };
    drawWires();
    inspect();
    live();
  } else {
    drag = { kind: "pan", x: start.x, y: start.y, moved: false };
  }
});

/** The push button that is being held. */
let pressed: string | undefined;
function release() {
  if (!pressed) return;
  send({ type: "set", id: pressed, key: "pressed", value: false });
  world.querySelector(`[data-press="${pressed}"]`)?.classList.remove("down");
  pressed = undefined;
}
for (const event of ["pointerup", "pointercancel", "blur"]) window.addEventListener(event, release);

/** Shows which holes are connected with the one under the pointer. */
let lit = "";
function light(pin = "") {
  if (pin === lit) return;
  lit = pin;
  for (const hole of world.querySelectorAll(".hole.strip")) hole.classList.remove("strip");
  const [id, name] = pin.split(".");
  const module = board.modules.find((m) => m.id === id);
  const strip = module && CATALOG[module.type].strips?.find((s) => s.includes(name));
  for (const other of strip ?? []) world.querySelector(`[data-pin="${id}.${other}"]`)?.classList.add("strip");
}

svg.addEventListener("pointermove", (event) => {
  const p = local(event);
  // while a wire is dragged the pointer is captured, so ask what lies under it
  light(document.elementFromPoint(event.clientX, event.clientY)?.closest<SVGElement>("[data-pin]")?.dataset.pin);
  if (!drag) return pending ? preview(inWorld(p)) : undefined;
  if (drag.kind === "resize") {
    // the size whose corner is closest to the pointer, measured from where the module was
    const { module, before } = drag;
    const to = inWorld(p);
    // as large as at 100 %, turned as it is
    const { width, height } = sizeOf({ ...module, settings: { ...module.settings, size: 1 } });
    const wanted = Math.max((to.x / UNIT - module.x) / width, (to.y / UNIT - module.y) / height);
    const size = SIZES.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
    const next = resizeModule(before, module.id, size);
    if (board.modules.find((m) => m.id === module.id)!.settings.size !== size) {
      board = size === module.settings.size ? before : next;
      draw();
    }
  } else if (drag.kind === "bend") {
    const { from, to } = board.wires[drag.index];
    const [a, b, m] = [at(from), at(to), inWorld(p)];
    const x = m.x - (a.x + b.x) / 2;
    const y = m.y - (a.y + b.y) / 2;
    // close to the straight line it snaps to it
    const units = (v: number) => Math.round((v / UNIT) * 10) / 10;
    board = bendWire(board, drag.index, Math.hypot(x, y) < 8 ? [0, 0] : [units(x), units(y)]);
    drawWires();
  } else if (drag.kind === "knob") {
    // only the change of the angle counts, so the knob does not jump when grabbed or at its stops
    const angle = bearing(event, drag.center);
    const step = ((angle - drag.angle + 540) % 360) - 180;
    drag.angle = angle;
    drag.turned = Math.min(1, Math.max(0, drag.turned + step / 270));
    turn(drag.id, drag.key, KNOBS[drag.key].fromTurn(drag.turned, Number(board.modules.find((m) => m.id === (drag as { id: string }).id)!.settings[drag.key])));
  } else if (drag.kind === "wire") {
    drag.moved = true;
    preview(inWorld(p));
  } else if (drag.kind === "pan") {
    if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < 4) return;
    drag.moved = true;
    view.x += p.x - drag.x;
    view.y += p.y - drag.y;
    drag.x = p.x;
    drag.y = p.y;
    place();
  } else {
    const { module } = drag;
    drag.to = {
      x: module.x + Math.round((p.x - drag.x) / (UNIT * view.zoom)),
      y: module.y + Math.round((p.y - drag.y) / (UNIT * view.zoom)),
    };
    // show the module and its wires where it would land
    const element = world.querySelector<SVGGElement>(`.module[data-id="${module.id}"]`)!;
    element.setAttribute("transform", `translate(${drag.to.x * UNIT} ${drag.to.y * UNIT})`);
    const dx = drag.to.x - module.x;
    const dy = drag.to.y - module.y;
    element.classList.toggle("blocked", moveModule(board, module.id, drag.to.x, drag.to.y) === board && (dx !== 0 || dy !== 0));
    const moving = [module, ...riders(board, module.id)];
    for (const rider of moving.slice(1)) {
      world.querySelector(`.module[data-id="${rider.id}"]`)!.setAttribute("transform", `translate(${(rider.x + dx) * UNIT} ${(rider.y + dy) * UNIT})`);
    }
    drawWires({ ...board, modules: board.modules.map((m) => (moving.some((r) => r.id === m.id) ? { ...m, x: m.x + dx, y: m.y + dy } : m)) });
  }
});

svg.addEventListener("pointerup", (event) => {
  const done = drag;
  drag = undefined;
  if (!done) return;
  if (done.kind === "resize") {
    if (board !== done.before) changed();
    draw();
  } else if (done.kind === "bend") {
    if (board !== done.before) changed();
    draw();
  } else if (done.kind === "knob") {
    if (Number(board.modules.find((m) => m.id === done.id)?.settings[done.key]) !== done.start) changed();
  } else if (done.kind === "wire") {
    const pin = document.elementFromPoint(event.clientX, event.clientY)?.closest<SVGElement>("[data-pin]")?.dataset.pin;
    // a click without dragging keeps the wire in the hand until the next pin
    if (pin === done.origin) {
      pending = done.from;
      return preview(at(done.origin));
    }
    if (pin && pin !== done.from) return finishWire(done.from, pin);
    drop();
  } else if (done.kind === "pan") {
    if (!done.moved) {
      selected = undefined;
      draw();
    }
  } else {
    const next = moveModule(board, done.module.id, done.to.x, done.to.y);
    if (next === board) draw();
    else commit(next); // plugging in or out changes the circuit
  }
});

svg.addEventListener("pointercancel", () => {
  if (drag?.kind === "knob" || drag?.kind === "bend" || drag?.kind === "resize") changed();
  drag = undefined;
  drop();
  draw();
});

// ---- view ----

function zoom(factor: number, around?: { x: number; y: number }) {
  const box = svg.getBoundingClientRect();
  const p = around ?? { x: box.width / 2, y: box.height / 2 };
  const next = Math.min(3, Math.max(0.3, view.zoom * factor));
  view.x = p.x - ((p.x - view.x) / view.zoom) * next;
  view.y = p.y - ((p.y - view.y) / view.zoom) * next;
  view.zoom = next;
  place();
}

function fit() {
  if (!board.modules.length) {
    Object.assign(view, { x: 20, y: 20, zoom: 1 });
    return place();
  }
  const box = svg.getBoundingClientRect();
  const left = Math.min(...board.modules.map((m) => m.x)) - 2;
  const top = Math.min(...board.modules.map((m) => m.y)) - 2;
  const right = Math.max(...board.modules.map((m) => m.x + sizeOf(m).width)) + 2;
  const bottom = Math.max(...board.modules.map((m) => m.y + sizeOf(m).height)) + 2;
  // keep the right edge free for the inspector, if the window is wide enough
  const width = box.width > 700 ? box.width - 240 : box.width;
  view.zoom = Math.min(1.5, Math.max(0.3, Math.min(width / ((right - left) * UNIT), box.height / ((bottom - top) * UNIT))));
  view.x = (width - (right + left) * UNIT * view.zoom) / 2;
  view.y = (box.height - (bottom + top) * UNIT * view.zoom) / 2;
  place();
}

svg.addEventListener("wheel", (event) => {
  event.preventDefault();
  // pinching on a trackpad arrives as a wheel with Ctrl; a mouse wheel moves in large vertical steps
  const mouse = event.deltaX === 0 && (event.deltaMode !== 0 || Math.abs(event.deltaY) >= 80);
  if (event.ctrlKey || event.metaKey || mouse) {
    zoom(Math.exp(-event.deltaY * (mouse && !event.ctrlKey ? 0.0015 : 0.01)), local(event));
  } else {
    view.x -= event.deltaX;
    view.y -= event.deltaY;
    place();
  }
}, { passive: false });

// ---- toolbar and keys ----

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-add]")) {
  button.addEventListener("click", () => {
    const box = svg.getBoundingClientRect();
    const middle = inWorld({ x: box.width / 2, y: box.height / 2 });
    const added = addModule(board, button.dataset.add!, Math.round(middle.x / UNIT) - 2, Math.round(middle.y / UNIT) - 2);
    selected = { module: added.id };
    commit(added.board);
  });
}
$("undo").addEventListener("click", () => travel(history.undo()));
$("redo").addEventListener("click", () => travel(history.redo()));
$("in").addEventListener("click", () => zoom(1.25));
$("out").addEventListener("click", () => zoom(0.8));
$("fit").addEventListener("click", fit);

// ---- files, samples and editor ----

const question = $<HTMLDialogElement>("unsaved");

/** True if the board may be replaced: nothing is unsaved, or the user says so. */
async function mayReplace(): Promise<boolean> {
  if (stringify(board, name) === saved || !board.modules.length) return true;
  if (question.open) return false;
  question.returnValue = ""; // stays empty on Escape
  question.showModal();
  await new Promise((closed) => question.addEventListener("close", closed, { once: true }));
  if (question.returnValue !== "save") return question.returnValue === "discard";
  return save();
}

/** Puts another circuit on the board. Undo brings the old one back. */
function show(next: Board, title: string, baseline = true) {
  board = next;
  name = title;
  if (baseline) saved = stringify(board, name);
  selected = undefined;
  drop();
  changed();
  draw();
  fit();
  load(true);
}

async function save(): Promise<boolean> {
  const text = stringify(board, name);
  const filename = `${name.replace(/[^a-z0-9 _-]+/gi, "").trim() || "Circuit"}.json`;
  try {
    if (!(await saveText(filename, text))) {
      status("Not saved");
      return false;
    }
  } catch (error) {
    status((error as Error).message);
    return false;
  }
  saved = text;
  keep();
  status(`Saved ${filename}`);
  return true;
}

$("new").addEventListener("click", async () => {
  if (!(await mayReplace())) return;
  show(EMPTY, "Circuit");
  status("Empty board");
});
$("save").addEventListener("click", () => void save());

const picker = $<HTMLInputElement>("file"); // no filter: the Mac dialog would grey files out
$("load").addEventListener("click", () => picker.click());
picker.addEventListener("change", async () => {
  const chosen = picker.files?.[0];
  picker.value = "";
  if (!chosen) return;
  const { file, errors, notes } = check(await chosen.text());
  if (!file) return status(`${chosen.name}: ${errors[0]}`);
  if (!(await mayReplace())) return;
  show(file.board, file.name);
  status([`Loaded "${file.name}"`, ...notes].join(" · "));
});

const choose = $<HTMLSelectElement>("sample");
for (const sample of SAMPLES) choose.append(new Option(sample.name, sample.id));
choose.addEventListener("change", async () => {
  const sample = SAMPLES.find((s) => s.id === choose.value);
  choose.value = "";
  choose.blur();
  if (!sample || !(await mayReplace())) return;
  show(sample.board, sample.name);
  status(sample.hint);
});

const editor = $("editor");
const source = $<HTMLTextAreaElement>("source");
const apply = $<HTMLButtonElement>("apply");
/** The board as it was put into the editor, to tell typing from changes on the board. */
let edited = "";

function validate() {
  const { errors, notes } = check(source.value);
  apply.disabled = errors.length > 0;
  $("problems").textContent = errors.length ? errors.join("\n") : notes.join("\n") || "Looks good.";
  $("problems").classList.toggle("error", errors.length > 0);
}

function read() {
  edited = source.value = stringify(board, name);
  validate();
}

function showEditor(on: boolean) {
  editor.hidden = !on;
  $("edit").setAttribute("aria-pressed", String(on));
  if (on) read();
}

$("edit").addEventListener("click", () => showEditor(editor.hidden === true));
$("close").addEventListener("click", () => showEditor(false));
$("reread").addEventListener("click", read);
source.addEventListener("input", validate);
apply.addEventListener("click", async () => {
  const { file, notes } = check(source.value);
  if (!file) return;
  // editing the board's own text loses nothing, another circuit or an outdated text may
  const outdated = edited !== stringify(board, name);
  if ((outdated || file.name !== name) && !(await mayReplace())) return;
  show(file.board, file.name, false);
  read();
  status(["Applied", ...notes].join(" · "));
});

try {
  restore.checked = localStorage.getItem("circuits.restore") !== "0";
  const { file } = restore.checked ? check(localStorage.getItem(STORED) ?? "") : { file: undefined };
  if (file) {
    ({ board, name } = file);
    saved = localStorage.getItem(BASELINE) ?? saved; // unsaved changes stay unsaved
    history = new History({ board, name }); // undo does not lead back before the start
  }
} catch { /* storage may be blocked */ }
restore.addEventListener("change", () => {
  try { localStorage.setItem("circuits.restore", restore.checked ? "1" : "0"); } catch { /* storage may be blocked */ }
});

// the picture for the browser tab, the Dock of the desktop app and the offer to install it
type Desktop = {
  app?: { dock: { setIcon(png: string): Promise<unknown> } };
  install?: { state(): Promise<string>; request(): Promise<unknown> };
};
const icon = drawIcon();
document.head.append(Object.assign(document.createElement("link"), { rel: "icon", href: icon }));
$<HTMLImageElement>("logo").src = icon;
const claude = (window as { claude?: { use?: (name: string) => Promise<Desktop | null> } }).claude;
if (typeof claude?.use === "function") claude.use("desktop").then(async (desktop) => {
  desktop?.app?.dock.setIcon(icon).catch(console.error);
  if ((await desktop?.install?.state()) !== "available") return;
  $("install").hidden = false;
  $("install").addEventListener("click", () => void desktop!.install!.request());
}).catch(() => {});

// ---- console ----

const host: Host = {
  board: () => board,
  change(next, electric = true) {
    drag = undefined;
    drop();
    // what was selected may be gone
    if (selected && ("wire" in selected ? next.wires.length !== board.wires.length : !next.modules.some((m) => m.id === (selected as { module: string }).module))) {
      selected = undefined;
    }
    commit(next, electric);
  },
  set,
  replace: (id) => void send({ type: "replace", id }),
  press(id, down) {
    if (down) held.add(id);
    else held.delete(id);
    send({ type: "set", id, key: "pressed", value: down });
    draw();
  },
  async state() {
    await send({ type: "tick", milliseconds: 0 });
    return state;
  },
  middle() {
    const box = svg.getBoundingClientRect();
    const middle = inWorld({ x: box.width / 2, y: box.height / 2 });
    return { x: Math.round(middle.x / UNIT) - 2, y: Math.round(middle.y / UNIT) - 2 };
  },
  undo() {
    const can = history.canUndo;
    travel(history.undo());
    return can;
  },
  redo() {
    const can = history.canRedo;
    travel(history.redo());
    return can;
  },
  async fresh() {
    if (!(await mayReplace())) return false;
    show(EMPTY, "Circuit");
    status("Empty board");
    return true;
  },
  save,
  load: () => picker.click(),
  async sample(id) {
    const sample = SAMPLES.find((s) => s.id === id);
    if (!sample || !(await mayReplace())) return false;
    show(sample.board, sample.name);
    status(sample.hint);
    return true;
  },
  edit: () => showEditor(true),
  fit,
  pause,
  speed(value) {
    $<HTMLSelectElement>("speed").value = String(value);
    live();
  },
  dark: (mode) => setDark(mode),
};

const panel = $("console");
const prompt = consoleView(panel, host);

function showConsole(on: boolean) {
  panel.hidden = !on;
  $("console-toggle").setAttribute("aria-pressed", String(on));
  if (on) prompt.focus();
  else svg.focus();
}

$("console-toggle").addEventListener("click", () => showConsole(panel.hidden === true));
panel.addEventListener("keydown", (e) => {
  if (e.key === "Escape") showConsole(false);
});

document.addEventListener("keydown", (event) => {
  if (question.open) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    showConsole(panel.hidden === true);
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    void save();
    return;
  }
  if ((event.target as HTMLElement).closest("input, select, textarea")) return;

  const command = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  if (command && key === "z") travel(event.shiftKey ? history.redo() : history.undo());
  else if (command && key === "y") travel(history.redo());
  else if (command) return;
  else if (key === "delete" || key === "backspace") remove();
  else if (key === "escape") {
    drag = undefined;
    selected = undefined;
    drop();
    draw();
  } else if (key === "r" && selected && "module" in selected) commit(rotateModule(board, selected.module));
  else if (key.startsWith("arrow") && selected && "module" in selected) {
    const id = selected.module;
    const module = board.modules.find((m) => m.id === id)!;
    const dx = key === "arrowleft" ? -1 : key === "arrowright" ? 1 : 0;
    const dy = key === "arrowup" ? -1 : key === "arrowdown" ? 1 : 0;
    commit(moveModule(board, id, module.x + dx, module.y + dy));
  } else return;
  event.preventDefault();
});

/** Looks that the viewer keeps in his browser. */
for (const [id, apply] of [
  ["symbols", (on: boolean) => document.body.classList.toggle("no-symbols", !on)],
  ["plan", (on: boolean) => { diagram.hidden = !on; }],
  ["modern", (on: boolean) => document.body.classList.toggle("modern", on)],
  ["flow", (on: boolean) => document.body.classList.toggle("no-flow", !on)],
  ["sound", (on: boolean) => { muted = !on; }],
] as const) {
  const box = $<HTMLInputElement>(id);
  try {
    const stored = localStorage.getItem(`circuits.${id}`);
    if (stored !== null) box.checked = stored === "1";
  } catch { /* storage may be blocked */ }
  apply(box.checked);
  box.addEventListener("change", () => {
    apply(box.checked);
    try { localStorage.setItem(`circuits.${id}`, box.checked ? "1" : "0"); } catch { /* storage may be blocked */ }
  });
}

// Dark mode follows the system until it is set by hand.
const darkBox = $<HTMLInputElement>("dark");
const system = matchMedia("(prefers-color-scheme: dark)");
let darkMode: DarkMode = "auto";
try {
  const kept = localStorage.getItem("circuits.dark");
  if (kept === "on" || kept === "off") darkMode = kept;
} catch { /* storage may be blocked */ }
function shade() {
  darkBox.checked = darkMode === "on" || (darkMode === "auto" && system.matches);
  document.documentElement.classList.toggle("dark", darkBox.checked);
}
function setDark(mode: DarkMode = darkBox.checked ? "off" : "on"): DarkMode {
  darkMode = mode;
  shade();
  try { localStorage.setItem("circuits.dark", mode); } catch { /* storage may be blocked */ }
  return mode;
}
system.addEventListener("change", shade);
darkBox.addEventListener("change", () => setDark(darkBox.checked ? "on" : "off"));
shade();

draw();
fit();
// a restored circuit starts whole
load(true);

// ---- time ----

function speed() {
  return Number($<HTMLSelectElement>("speed").value);
}
let paused = false;
function pause(on: boolean) {
  paused = on;
  $("pause").setAttribute("aria-pressed", String(paused));
  $<HTMLButtonElement>("step").disabled = !paused;
  live();
}
$("pause").addEventListener("click", () => pause(!paused));
// one step is as much time as passes between two pictures
$("step").addEventListener("click", () => void send({ type: "tick", milliseconds: TICK, speed: speed() }));
$("speed").addEventListener("change", live);

let last = performance.now();
let busy = false;
setInterval(async () => {
  if (busy) return;
  const now = performance.now();
  const milliseconds = now - last;
  last = now;
  if (paused) return;
  busy = true;
  await send({ type: "tick", milliseconds, speed: speed() });
  busy = false;
}, TICK);

// ---- current on the wires ----

/** Dots that wander from plus to minus, faster with more current. */
const offsets: number[] = [];
let drawnAt = performance.now();
function flow(now: number) {
  const seconds = Math.min(0.1, (now - drawnAt) / 1000);
  drawnAt = now;
  for (const path of world.querySelectorAll<SVGPathElement>(".flow")) {
    const i = Number(path.dataset.flow);
    const amps = state?.wires[i] ?? 0;
    const flowing = Math.abs(amps) > FLOWING;
    path.style.display = flowing ? "" : "none";
    if (!flowing) continue;
    if (!paused) offsets[i] = ((offsets[i] ?? 0) - Math.sign(amps) * 14 * Math.log10(Math.abs(amps) / (FLOWING / 2)) * seconds) % 14;
    path.style.strokeDashoffset = String(offsets[i] ?? 0);
  }
  requestAnimationFrame(flow);
}
requestAnimationFrame(flow);
