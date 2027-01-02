/** The console: one table of commands is the source for running, help, completion and suggestions. */
import {
  EMPTY, LABEL_LENGTH, WIRE_COLORS, colorName, addModule, breadboardOf, connect, findPin, isFree, isSeated, moveModule,
  removeModule, removeWire, resizeModule, rotateModule, setLabel, setSetting, type Board, type BoardModule,
} from "./board.ts";
import { CHOICES, FREE_COLORS, limitsOf } from "./boardfile.ts";
import { isHex } from "./led.ts";
import { CATALOG } from "./catalog.ts";
import { SAMPLES } from "./samples.ts";
import type { State } from "./simulation.ts";
import { meant } from "./text.ts";

/** What the console needs from the app. */
export interface Host {
  board(): Board;
  /** Takes over an edited board. `electric` tells whether the circuit changed. */
  change(next: Board, electric?: boolean): void;
  set(id: string, key: string, value: number | boolean | string): void;
  /** Puts a new part in place of a burnt one. */
  replace(id: string): void;
  /** Keeps a button down or lets it go. */
  press(id: string, down: boolean): void;
  /** What the simulation says now. */
  state(): Promise<State | undefined>;
  /** Where a new module should appear, in grid units. */
  middle(): { x: number; y: number };
  undo(): boolean;
  redo(): boolean;
  /** False if the user keeps what is there. */
  fresh(): Promise<boolean>;
  save(): Promise<boolean>;
  load(): void;
  sample(id: string): Promise<boolean>;
  edit(): void;
  fit(): void;
  pause(paused: boolean): void;
  speed(value: number): void;
  /** Without a mode: the other of light and dark. Returns what is set now. */
  dark(mode?: DarkMode): DarkMode;
}

export type DarkMode = "on" | "off" | "auto";
const DARK_MODES: string[] = ["on", "off", "auto"];

export interface Reply {
  ok: boolean;
  lines: string[];
  clear?: boolean;
}

/** What an argument can be, decides what is offered for completion. */
type Kind = "type" | "name" | "start" | "module" | "button" | "pin" | "wired" | "setting" | "value" | "color" | "hole" | "number" | "text" | "speed" | "dark" | "sample" | "topic";

interface Command {
  name: string;
  args: Kind[];
  /** The first of the arguments that must be given. */
  required: number;
  usage: string;
  help: string;
  run(args: string[], host: Host): string[] | Promise<string[]>;
}

/** Other names a type can be added with. */
const TYPE_NAMES: Record<string, string> = {
  "555": "timer", "4017": "ring", "4026": "counter", "7segment": "display", psu: "supply", multimeter: "meter",
  potentiometer: "pot", dip: "dip4", oscilloscope: "scope", cap: "capacitor", transistor: "npn", bulb: "lamp", lm386: "amp", "4066": "analog", "595": "shift", ledbar: "bar8", bar: "bar8", loudspeaker: "speaker",
};
/** The setting that "add" takes as its last argument. */
const MAIN_SETTING: Record<string, string> = {
  resistor: "ohms", pot: "ohms", capacitor: "farads", led: "color", bar8: "color", bar10: "color", display: "color", supply: "volts", battery: "cell",
  generator: "hz", meter: "mode", gate: "kind", ldr: "light", switch: "closed", lamp: "bulb", buzzer: "sound", motor: "load",
};
const SETTING_NAMES: Record<string, string> = { voltage: "volts", resistance: "ohms", capacitance: "farads", frequency: "hz", colour: "color", current: "limit" };
const SPEEDS: Record<string, number> = { "1": 1, "1/10": 0.1, "1/100": 0.01, "1/1000": 0.001 };

const typeNames = () => Object.keys(CATALOG);
/** The settings a user can change; whether a button is down is not one. */
const settingsOf = (type: string) => Object.keys(CATALOG[type].settings).filter((key) => key !== "pressed");

function find(board: Board, id: string): BoardModule {
  const module = board.modules.find((m) => m.id === id);
  if (!module) throw new Error(`No module "${id}"${meant(id, board.modules.map((m) => m.id))}`);
  return module;
}

function pin(board: Board, text: string): string {
  const [id, name] = text.split(".");
  const pins = CATALOG[find(board, id).type].pins.map((p) => p.name);
  if (!name) throw new Error(`"${text}" needs a pin, like ${id}.${pins[0]}`);
  if (!pins.includes(name)) throw new Error(`${id} has no pin "${name}"${meant(name, pins)}`);
  return text;
}

/** 330, 4k7, 10k, 1M, 100n, 10u, 9v, 2kHz, 50 %. For resistances and frequencies "m" means mega. */
export function parseNumber(text: string, key = ""): number {
  const match = /^([+-]?\d+(?:[.,]\d+)?|[+-]?\d*[.,]\d+|\d+e[+-]?\d+)\s*(p|n|u|µ|m|k)?(\d*)\s*(ohms?|Ω|hz|f|v|a|%)?$/i.exec(text.trim());
  if (!match) throw new Error(`"${text}" is not a number`);
  const [, digits, prefix = "", decimals] = match;
  const mega = prefix === "M" || (prefix === "m" && (key === "ohms" || key === "hz"));
  const factor = mega ? 1e6 : ({ p: 1e-12, n: 1e-9, u: 1e-6, µ: 1e-6, m: 1e-3, k: 1e3, "": 1 } as Record<string, number>)[prefix.toLowerCase()];
  // 4k7 is 4700
  const value = Number((decimals ? `${digits}.${decimals}` : digits).replace(",", "."));
  if (!Number.isFinite(value) || (decimals && (!prefix || /[.,]/.test(digits)))) throw new Error(`"${text}" is not a number`);
  return Number((value * factor).toPrecision(12));
}

/** The value of a setting from what was typed, checked like in a circuit file. */
function parseSetting(type: string, key: string, text: string): number | boolean | string {
  if (FREE_COLORS.includes(key) && isHex(text)) return text.toLowerCase();
  if (Object.hasOwn(CHOICES, key)) {
    const choice = CHOICES[key].find((c) => c.toLowerCase() === text.toLowerCase());
    if (choice === undefined) throw new Error(`"${key}" is one of ${CHOICES[key].join(", ")}`);
    return choice;
  }
  if (typeof CATALOG[type].settings[key] === "boolean") {
    const word = text.toLowerCase();
    if (!["on", "off", "true", "false"].includes(word)) throw new Error(`"${key}" is on or off`);
    return word === "on" || word === "true";
  }
  const value = parseNumber(text, key);
  const [min, max] = limitsOf(type, key);
  if (!(value >= min && value <= max)) throw new Error(`"${key}" goes from ${min} to ${max}`);
  return value;
}

const shown = (value: unknown) => (typeof value === "boolean" ? (value ? "on" : "off") : String(value));

/** A hole of a breadboard, "c5" or "bb1.c5". */
function hole(board: Board, text: string): { base: BoardModule; name: string } {
  const [first, second] = text.split(".");
  const base = second ? find(board, first) : board.modules.find((m) => CATALOG[m.type].holes);
  if (!base || !CATALOG[base.type].holes) throw new Error(second ? `${first} is no breadboard` : "There is no breadboard on the board");
  const name = second ?? first;
  if (!CATALOG[base.type].pins.some((p) => p.name === name)) throw new Error(`${base.id} has no hole "${name}"`);
  return { base, name };
}

function describe(type: string): string[] {
  const module = CATALOG[type];
  if (module.holes) return [`${type}: holes a1 to j30, rails tp, tn (top) and bp, bn (bottom) with 1 to 30`];
  const lines = module.chip
    ? [`${type} (${module.chip.title}): ${module.chip.help}`, ...module.chip.pins.map((p, i) => `  ${String(i + 1).padStart(2)} ${p.name.padEnd(4)} ${p.help}`)]
    : [`${type}: pins ${module.pins.map((p) => p.name).join(", ")}`];
  for (const key of settingsOf(type)) {
    const range = Object.hasOwn(CHOICES, key) ? CHOICES[key].join(" | ")
      : typeof module.settings[key] === "boolean" ? "on | off" : limitsOf(type, key).join(" to ");
    lines.push(`  ${key.padEnd(12)} ${range}  (${shown(module.settings[key])})`);
  }
  return lines;
}

export const COMMANDS: Command[] = [
  {
    name: "add", args: ["type", "name", "start"], required: 1, usage: "add <type> [name] [value]", help: "Add a module",
    run([typed, ...rest], host) {
      const type = TYPE_NAMES[typed.toLowerCase()] ?? typed.toLowerCase();
      if (!Object.hasOwn(CATALOG, type)) throw new Error(`Unknown type "${typed}"${meant(type, typeNames())}`);
      const board = host.board();
      let [name, value] = rest as [string | undefined, string | undefined];
      const key = MAIN_SETTING[type];
      // "add resistor 330" gives a value and leaves the name to the app
      if (name !== undefined && value === undefined && key && !/^[a-z][a-z_-]*\d+$/i.test(name)) {
        try {
          parseSetting(type, key, name);
          [name, value] = [undefined, name];
        } catch { /* it is a name after all */ }
      }
      if (name !== undefined && !/^[a-z][a-z0-9_-]*$/i.test(name)) throw new Error(`A name is made of letters and digits`);
      if (name !== undefined && board.modules.some((m) => m.id === name)) throw new Error(`There is already a ${name}`);
      if (value !== undefined && !key) throw new Error(`A ${type} takes no value`);
      const middle = host.middle();
      const added = addModule(board, type, middle.x, middle.y);
      const id = name ?? added.id;
      let next: Board = { ...added.board, modules: added.board.modules.map((m) => (m.id === added.id ? { ...m, id } : m)) };
      if (value !== undefined) next = setSetting(next, id, key, parseSetting(type, key, value));
      host.change(next);
      return [`Added ${id}${value === undefined ? "" : `, ${key} ${shown(find(next, id).settings[key])}`}`];
    },
  },
  {
    name: "remove", args: ["module"], required: 1, usage: "remove <module>", help: "Remove a module and its wires",
    run([id], host) {
      find(host.board(), id);
      host.change(removeModule(host.board(), id));
      return [`Removed ${id}`];
    },
  },
  {
    name: "wire", args: ["pin", "pin", "color"], required: 2, usage: "wire <pin> <pin> [colour]", help: "Connect two pins",
    run([from, to, color], host) {
      const board = host.board();
      const next = connect(board, pin(board, from), pin(board, to));
      if (next === board) throw new Error(from === to ? "A wire needs two pins" : `${from} and ${to} are already connected`);
      if (color !== undefined) {
        const word = color.toLowerCase();
        const named = WIRE_COLORS.indexOf(word);
        const index = named >= 0 ? named : isHex(word) ? word : -1;
        if (index === -1) throw new Error(`Colours are ${WIRE_COLORS.join(", ")} or like #ff8800`);
        next.wires[next.wires.length - 1] = { ...next.wires.at(-1)!, color: index };
      }
      host.change(next);
      return [`${from} - ${to}`];
    },
  },
  {
    name: "unwire", args: ["wired", "wired"], required: 1, usage: "unwire <pin> [pin]", help: "Remove the wires of a pin, or the one between two",
    run([from, to], host) {
      let board = host.board();
      pin(board, from);
      if (to !== undefined) pin(board, to);
      const hits = board.wires.flatMap((w, i) => {
        const other = w.from === from ? w.to : w.to === from ? w.from : undefined;
        return other !== undefined && (to === undefined || other === to) ? [i] : [];
      });
      if (!hits.length) throw new Error(`No wire at ${from}${to ? ` to ${to}` : ""}`);
      for (const i of hits.reverse()) board = removeWire(board, i);
      host.change(board);
      return [`Removed ${hits.length} wire${hits.length > 1 ? "s" : ""}`];
    },
  },
  {
    name: "set", args: ["setting", "value"], required: 2, usage: "set <module.setting> <value>", help: "Change a value",
    run([target, text], host) {
      const [id, typed = ""] = target.split(".");
      const module = find(host.board(), id);
      const keys = settingsOf(module.type);
      let key = keys.includes(typed) ? typed : SETTING_NAMES[typed] ?? typed;
      // the colour of a motor is its paint
      if (key === "color" && keys.includes("paint")) key = "paint";
      if (!keys.includes(key)) throw new Error(keys.length ? `${id} has no setting "${typed}", it has ${keys.join(", ")}` : `${id} has nothing to set`);
      const value = parseSetting(module.type, key, text);
      // a larger instrument may have to move, so that goes over the board
      if (key === "size") host.change(resizeModule(host.board(), id, Number(value)), false);
      else host.set(id, key, value);
      return [`${id}.${key} = ${shown(value)}`];
    },
  },
  {
    name: "name", args: ["module", "text"], required: 1, usage: "name <module> [text]", help: "Give a module a name of its own, or take it away",
    run([id, text = ""], host) {
      find(host.board(), id);
      if (text.length > LABEL_LENGTH) throw new Error(`A name has at most ${LABEL_LENGTH} characters`);
      host.change(setLabel(host.board(), id, text), false);
      return [text ? `${id} is now "${text}"` : `${id} has no name of its own`];
    },
  },
  {
    name: "plug", args: ["module", "hole"], required: 2, usage: "plug <part> <hole>", help: "Put the first leg of a part into a hole",
    run([id, where], host) {
      const board = host.board();
      const part = find(board, id);
      if (!CATALOG[part.type].pluggable) throw new Error(`${id} cannot be plugged in`);
      const { base, name } = hole(board, where);
      const first = CATALOG[part.type].pins[0].name;
      const from = findPin(board, `${id}.${first}`);
      const to = findPin(board, `${base.id}.${name}`);
      const moved = { ...part, x: part.x + to.x - from.x, y: part.y + to.y - from.y };
      if (!isSeated(moved, base) || !isFree(board, moved)) throw new Error(`${id} does not fit at ${name}`);
      host.change(moveModule(board, id, moved.x, moved.y));
      return [`${id}.${first} is in ${base.id}.${name}`];
    },
  },
  {
    name: "move", args: ["module", "number", "number"], required: 3, usage: "move <module> <x> <y>", help: "Move a module to a place of the grid",
    run([id, x, y], host) {
      const module = find(host.board(), id);
      const to = [x, y].map(Number);
      if (!to.every((n) => Number.isInteger(n) && Math.abs(n) <= 1000)) throw new Error(`A place is two whole numbers`);
      const next = moveModule(host.board(), id, to[0], to[1]);
      if (next === host.board() && (module.x !== to[0] || module.y !== to[1])) throw new Error(`There is no room at ${x}, ${y}`);
      host.change(next);
      return [`${id} is at ${x}, ${y}`];
    },
  },
  {
    name: "rotate", args: ["module"], required: 1, usage: "rotate <module>", help: "Turn a part a quarter",
    run([id], host) {
      find(host.board(), id);
      const next = rotateModule(host.board(), id);
      if (next === host.board()) throw new Error(`${id} stands upright`);
      host.change(next);
      return [`Turned ${id}`];
    },
  },
  {
    name: "replace", args: ["module"], required: 1, usage: "replace <module>", help: "Put in a new part for a burnt one",
    run([id], host) {
      find(host.board(), id);
      host.replace(id);
      return [`${id} is new`];
    },
  },
  {
    name: "press", args: ["button"], required: 1, usage: "press <button>", help: "Keep a button down",
    run([id], host) {
      if (find(host.board(), id).type !== "button") throw new Error(`${id} is no button`);
      host.press(id, true);
      return [`${id} is down`];
    },
  },
  {
    name: "release", args: ["button"], required: 1, usage: "release <button>", help: "Let a button go",
    run([id], host) {
      if (find(host.board(), id).type !== "button") throw new Error(`${id} is no button`);
      host.press(id, false);
      return [`${id} is up`];
    },
  },
  {
    name: "measure", args: ["pin", "pin"], required: 1, usage: "measure <pin> [pin]", help: "Voltage between two pins, or against 0 V",
    async run(pins, host) {
      const board = host.board();
      pins.forEach((p) => pin(board, p));
      const state = await host.state();
      const volts = (text: string) => {
        const [id, name] = text.split(".");
        const index = CATALOG[find(board, id).type].pins.findIndex((p) => p.name === name);
        return state?.modules[id]?.volts[index] ?? 0;
      };
      const value = volts(pins[0]) - (pins[1] ? volts(pins[1]) : 0);
      return [`${pins.join(" - ")}: ${(Math.abs(value) < 5e-4 ? 0 : value).toFixed(3)} V`];
    },
  },
  {
    name: "list", args: ["module"], required: 0, usage: "list [module]", help: "Show modules and wires",
    run([id], host) {
      const board = host.board();
      const modules = id ? [find(board, id)] : board.modules;
      const lines = modules.map((m) => {
        const base = breadboardOf(board, m);
        const values = settingsOf(m.type).filter((key) => id || m.settings[key] !== CATALOG[m.type].settings[key] || key === MAIN_SETTING[m.type])
          .map((key) => `${key} ${shown(m.settings[key])}`);
        return [m.id.padEnd(8), m.type.padEnd(11), m.label ? `"${m.label}"` : "", ...values, base ? `in ${base.id}` : "", id ? `at ${m.x} ${m.y}` : ""].filter(Boolean).join("  ");
      });
      for (const { from, to, color } of board.wires) {
        if (!id || from.startsWith(`${id}.`) || to.startsWith(`${id}.`)) lines.push(`${from} - ${to}  ${colorName(color)}`);
      }
      return lines.length ? lines : ["The board is empty"];
    },
  },
  { name: "pause", args: [], required: 0, usage: "pause", help: "Stop the time", run(_, host) { host.pause(true); return ["Paused"]; } },
  { name: "run", args: [], required: 0, usage: "run", help: "Let the time run again", run(_, host) { host.pause(false); return ["Running"]; } },
  {
    name: "speed", args: ["speed"], required: 1, usage: "speed <1|1/10|1/100|1/1000>", help: "Real time or slow motion",
    run([text], host) {
      if (!Object.hasOwn(SPEEDS, text)) throw new Error(`Speeds are ${Object.keys(SPEEDS).join(", ")}`);
      host.speed(SPEEDS[text]);
      return [text === "1" ? "Real time" : `Slowed to ${text}`];
    },
  },
  {
    name: "application.dark", args: ["dark"], required: 0, usage: "application.dark [on|off|auto]", help: "Switch dark mode, auto follows the system",
    run([mode], host) {
      const wanted = mode?.toLowerCase();
      if (wanted !== undefined && !DARK_MODES.includes(wanted)) throw new Error("Dark mode is on, off or auto");
      return [`Dark mode: ${host.dark(wanted as DarkMode | undefined)}`];
    },
  },
  { name: "undo", args: [], required: 0, usage: "undo", help: "Take back the last change", run: (_, host) => [host.undo() ? "Undone" : "Nothing to undo"] },
  { name: "redo", args: [], required: 0, usage: "redo", help: "Do it again", run: (_, host) => [host.redo() ? "Done again" : "Nothing to redo"] },
  { name: "new", args: [], required: 0, usage: "new", help: "Start with an empty board", async run(_, host) { return [(await host.fresh()) ? "Empty board" : "Not cleared"]; } },
  { name: "save", args: [], required: 0, usage: "save", help: "Save the circuit as a file", async run(_, host) { return [(await host.save()) ? "Saved" : "Not saved"]; } },
  { name: "load", args: [], required: 0, usage: "load", help: "Load a circuit file", run(_, host) { host.load(); return ["Choose a circuit file"]; } },
  {
    name: "sample", args: ["sample"], required: 0, usage: "sample [name]", help: "List or load sample circuits",
    async run([id], host) {
      if (!id) return SAMPLES.map((s) => `${s.id.padEnd(16)}${s.name}`);
      if (!SAMPLES.some((s) => s.id === id)) throw new Error(`No sample "${id}"${meant(id, SAMPLES.map((s) => s.id))}`);
      return [(await host.sample(id)) ? `Loaded ${id}` : "Not loaded"];
    },
  },
  { name: "edit", args: [], required: 0, usage: "edit", help: "Open the editor", run(_, host) { host.edit(); return []; } },
  { name: "fit", args: [], required: 0, usage: "fit", help: "Show the whole board", run(_, host) { host.fit(); return []; } },
  {
    name: "help", args: ["topic"], required: 0, usage: "help [command|type|module]", help: "This help, or one about a command or a module",
    run([topic], host) {
      if (topic === undefined) {
        const width = Math.max(...COMMANDS.map((c) => c.usage.length));
        return [...COMMANDS.map((c) => `${c.usage.padEnd(width)}  ${c.help}`), `Types: ${typeNames().join(", ")}`, "Tab completes, → takes the grey suggestion, ↑ and ↓ repeat earlier lines"];
      }
      const command = COMMANDS.find((c) => c.name === topic.toLowerCase());
      if (command) return [`${command.usage}   ${command.help}`];
      const type = host.board().modules.find((m) => m.id === topic)?.type ?? TYPE_NAMES[topic.toLowerCase()] ?? topic.toLowerCase();
      if (!Object.hasOwn(CATALOG, type)) throw new Error(`Nothing about "${topic}"${meant(topic, [...COMMANDS.map((c) => c.name), ...typeNames()])}`);
      return describe(type);
    },
  },
  { name: "clear", args: [], required: 0, usage: "clear", help: "Empty the console (new empties the board)", run: () => [] },
];

/** Arrows and dashes between pins are only for reading. A name of a module keeps them. */
function words(line: string): string[] {
  const all = line.trim().split(/\s+/).filter((w) => w !== "");
  return all[0]?.toLowerCase() === "name" ? all : all.filter((w) => w !== "->" && w !== "-");
}

export async function execute(line: string, host: Host): Promise<Reply> {
  const [name, ...args] = words(line);
  if (name === undefined) return { ok: true, lines: [] };
  try {
    const command = COMMANDS.find((c) => c.name === name.toLowerCase());
    if (!command) throw new Error(`Unknown command "${name}"${meant(name, COMMANDS.map((c) => c.name))}`);
    // a name may contain blanks
    if (command.args.at(-1) === "text" && args.length > command.args.length) args.splice(command.args.length - 1, args.length, args.slice(command.args.length - 1).join(" "));
    if (args.length < command.required || args.length > command.args.length) throw new Error(`Usage: ${command.usage}`);
    return { ok: true, lines: await command.run(args, host), clear: command.name === "clear" };
  } catch (error) {
    return { ok: false, lines: [error instanceof Error ? error.message : String(error)] };
  }
}

function candidatesFor(kind: Kind, board: Board, before: string[]): string[] {
  const modules = board.modules;
  const pins = () => modules.flatMap((m) => CATALOG[m.type].pins.map((p) => `${m.id}.${p.name}`));
  switch (kind) {
    case "type": return [...typeNames(), "555", "4017", "4026"];
    case "module": return modules.map((m) => m.id);
    case "button": return modules.filter((m) => m.type === "button").map((m) => m.id);
    case "pin": return pins();
    case "wired": return [...new Set(board.wires.flatMap((w) => [w.from, w.to]))];
    case "setting": return modules.flatMap((m) => settingsOf(m.type).map((key) => `${m.id}.${key}`));
    case "value": {
      const [id, typed = ""] = before[0].split(".");
      const module = modules.find((m) => m.id === id);
      if (!module) return [];
      const key = SETTING_NAMES[typed] ?? typed;
      if (Object.hasOwn(CHOICES, key)) return CHOICES[key];
      return typeof CATALOG[module.type].settings[key] === "boolean" ? ["on", "off"] : [];
    }
    case "start": {
      const type = TYPE_NAMES[before[0]] ?? before[0];
      return CHOICES[MAIN_SETTING[type]] ?? [];
    }
    case "color": return WIRE_COLORS;
    case "hole": {
      const base = modules.find((m) => CATALOG[m.type].holes);
      return base ? CATALOG[base.type].pins.map((p) => p.name) : [];
    }
    case "speed": return Object.keys(SPEEDS);
    case "dark": return DARK_MODES;
    case "sample": return SAMPLES.map((s) => s.id);
    case "topic": return [...COMMANDS.map((c) => c.name), ...typeNames(), ...modules.map((m) => m.id)];
    default: return []; // names and numbers are up to the user
  }
}

/** What the last word of the line can become. "head" is the line before that word. */
export function complete(line: string, board: Board = EMPTY): { head: string; candidates: string[]; more: boolean } {
  const word = /\S*$/.exec(line)![0];
  const head = line.slice(0, line.length - word.length);
  const [name, ...before] = words(head);
  const command = COMMANDS.find((c) => c.name === name?.toLowerCase());
  const kind = name === undefined ? undefined : command?.args[before.length];
  const all = name === undefined ? COMMANDS.map((c) => c.name) : kind ? candidatesFor(kind, board, before) : [];
  const candidates = all.filter((c) => c.toLowerCase().startsWith(word.toLowerCase()));
  const more = name === undefined
    ? (COMMANDS.find((c) => c.name === candidates[0])?.args.length ?? 0) > 0
    : before.length + 1 < (command?.args.length ?? 0);
  return { head, candidates, more };
}

/** The grey text after the cursor: the rest of the first candidate for a begun word. */
export function suggestion(line: string, board: Board): string {
  const word = /\S*$/.exec(line)![0];
  if (!word) return "";
  return complete(line, board).candidates[0]?.slice(word.length) ?? "";
}

export function commonPrefix(texts: string[]): string {
  let prefix = texts[0] ?? "";
  for (const text of texts) while (!text.startsWith(prefix)) prefix = prefix.slice(0, -1);
  return prefix;
}
