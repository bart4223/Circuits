// Circuit files as JSON: writing, and checking with readable messages.
import { BULBS, PAINTS, SOUNDS } from "./devices.ts";
import { LABEL_LENGTH, WIRE_COLORS, colorName, WIRE_WIDTHS, freeSpot, isFree, pinPosition, type Board, type BoardModule, type Rotation } from "./board.ts";
import { CATALOG, CELLS, METER_MODES, WAVES } from "./catalog.ts";
import { GATE_KINDS } from "./chips.ts";
import { LED_COLORS, TRACE_COLORS, isHex } from "./led.ts";
import type { Settings } from "./module.ts";

/** Allowed values of the settings that are words. */
export const CHOICES: Record<string, string[]> = { trace1: Object.keys(TRACE_COLORS), trace2: Object.keys(TRACE_COLORS), color: LED_COLORS, bulb: Object.keys(BULBS), sound: SOUNDS, paint: PAINTS, cell: Object.keys(CELLS), mode: METER_MODES, wave: WAVES, kind: Object.keys(GATE_KINDS) };
/** These settings also take a colour of one's own. */
export const FREE_COLORS = ["color", "paint", "trace1", "trace2"];
/** Allowed values of the settings that are numbers. */
export const LIMITS: Record<string, [number, number]> = {
  ohms: [1, 1e7],
  watts: [0.05, 100],
  position: [0, 100],
  volts: [0, 30],
  limit: [0.001, 3],
  reverseVolts: [1, 100],
  farads: [1e-9, 1],
  rating: [1, 1000],
  hz: [0.1, 1e7],
  amplitude: [0, 10],
  offset: [-10, 10],
  timebase: [1e-7, 1],
  vdiv1: [0.1, 20],
  vdiv2: [0.1, 20],
  size: [0.75, 2],
  light: [0, 100],
  load: [0, 100],
};
/** The resistance inside a supply shares its name with the value of a resistor but has its own range. */
export const limitsOf = (type: string, key: string): [number, number] =>
  type === "supply" && key === "ohms" ? [0.01, 1000] : LIMITS[key];

/** One line per module and wire, easy to read and to edit. Settings are only written if they differ. */
export function stringify(board: Board, name: string): string {
  const line = (value: unknown) =>
    JSON.stringify(value, null, 1).replace(/\n\s*/g, " ").replace(/\[ /g, "[").replace(/ \]/g, "]");
  const list = (items: unknown[]) => (items.length ? `[\n${items.map((i) => `    ${line(i)}`).join(",\n")}\n  ]` : "[]");
  const modules = board.modules.map(({ id, type, x, y, rotation, settings, label }) => {
    const changed = Object.entries(settings).filter(([key, value]) => CATALOG[type].settings[key] !== value);
    return {
      id, type, ...(label ? { label } : {}), at: [x, y],
      ...(rotation ? { turn: rotation * 90 } : {}),
      ...(changed.length ? { settings: Object.fromEntries(changed) } : {}),
    };
  });
  const wires = board.wires.map((w) => [w.from, w.to, colorName(w.color), ...(w.bend ? [w.bend] : []), ...(w.width ? [w.width] : [])]);
  return `{\n  "circuits": 1,\n  "name": ${JSON.stringify(name)},\n  "modules": ${list(modules)},\n  "wires": ${list(wires)}\n}\n`;
}

/** Errors stop loading, notes only say what was changed or ignored. */
export interface Check {
  file?: { board: Board; name: string };
  errors: string[];
  notes: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function check(text: string): Check {
  const errors: string[] = [];
  const notes: string[] = [];
  const failed = (message?: string): Check => ({ errors: message ? [...errors, message] : errors, notes });
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return failed(`Not valid JSON: ${(error as Error).message}`);
  }
  if (!isObject(json)) return failed(`A circuit is an object with "circuits", "modules" and "wires"`);
  const ignored = (value: Record<string, unknown>, known: string[], where: string) => {
    for (const key of Object.keys(value)) if (!known.includes(key)) notes.push(`${where}"${key}" is ignored`);
  };
  ignored(json, ["circuits", "name", "modules", "wires"], "");
  if (json.circuits !== 1) errors.push(`"circuits" must be 1, the version of the format`);
  if (!Array.isArray(json.modules)) return failed(`"modules" must be a list`);
  if (json.wires !== undefined && !Array.isArray(json.wires)) return failed(`"wires" must be a list`);

  let board: Board = { modules: [], wires: [] };
  // breadboards first, so that the parts on them are recognised as plugged in
  const holds = (entry: unknown) => (isObject(entry) && entry.type === "breadboard" ? 0 : 1);
  const order = new Map<string, number>();
  const entries = json.modules.map((entry, i) => [entry, i] as const).sort(([a], [b]) => holds(a) - holds(b));
  entries.forEach(([entry, i]) => {
    if (!isObject(entry)) return errors.push(`Module ${i + 1} is not an object`);
    const { id, type, at, turn = 0, settings = {}, label = "" } = entry;
    if (typeof id !== "string" || !/^[a-z][a-z0-9_-]*$/i.test(id)) return errors.push(`Module ${i + 1} needs an "id" of letters and digits`);
    if (typeof type !== "string" || !Object.hasOwn(CATALOG, type)) return errors.push(`${id}: "type" must be one of ${Object.keys(CATALOG).join(", ")}`);
    if (board.modules.some((m) => m.id === id)) return errors.push(`The id ${id} is used twice`);
    if (!Array.isArray(at) || at.length !== 2 || !at.every((n) => Number.isInteger(n) && Math.abs(n) <= 1000)) {
      return errors.push(`${id}: "at" must be two whole numbers, like [4, 2]`);
    }
    if (![0, 90, 180, 270].includes(turn as number)) return errors.push(`${id}: "turn" must be 0, 90, 180 or 270`);
    if (CATALOG[type].holes && turn !== 0) return errors.push(`${id}: a breadboard cannot be turned`);
    if (typeof label !== "string" || label.length > LABEL_LENGTH) return errors.push(`${id}: "label" must be a text of at most ${LABEL_LENGTH} characters`);
    if (!isObject(settings)) return errors.push(`${id}: "settings" must be an object`);
    ignored(entry, ["id", "type", "label", "at", "turn", "settings"], `${id}: `);
    const values: Settings = { ...CATALOG[type].settings };
    for (const [key, value] of Object.entries(settings)) {
      if (!Object.hasOwn(values, key)) {
        notes.push(`${id}: the setting "${key}" is ignored`);
        continue;
      }
      if (Object.hasOwn(CHOICES, key)) {
        if (FREE_COLORS.includes(key) && isHex(value)) values[key] = value.toLowerCase();
        else if (!(CHOICES[key] as unknown[]).includes(value)) errors.push(`${id}: "${key}" must be one of ${CHOICES[key].join(", ")}${FREE_COLORS.includes(key) ? " or like #ff8800" : ""}`);
        else values[key] = value as string;
      } else if (typeof values[key] === "boolean") {
        if (typeof value !== "boolean") errors.push(`${id}: "${key}" must be true or false`);
        else values[key] = value;
      } else {
        const [min, max] = limitsOf(type, key);
        if (typeof value !== "number" || !(value >= min && value <= max)) errors.push(`${id}: "${key}" must be a number from ${min} to ${max}`);
        else values[key] = value;
      }
    }
    const upright = !!CATALOG[type].upright;
    if (upright && turn !== 0) notes.push(`${id} cannot be turned and stands upright`);
    let module: BoardModule = { id, type, x: at[0], y: at[1], rotation: (upright ? 0 : (turn as number) / 90) as Rotation, settings: values };
    if (label.trim()) module.label = label.trim();
    if (!isFree(board, module)) {
      module = freeSpot(board, module);
      notes.push(`${id} overlapped and was moved to [${module.x}, ${module.y}]`);
    }
    board = { ...board, modules: [...board.modules, module] };
    order.set(id, i);
  });
  board = { ...board, modules: [...board.modules].sort((a, b) => order.get(a.id)! - order.get(b.id)!) };
  if (errors.length) return failed();

  const exists = (pin: unknown) => {
    if (typeof pin !== "string") return false;
    const [id, name, more] = pin.split(".");
    const module = board.modules.find((m) => m.id === id);
    if (!module || more !== undefined || !CATALOG[module.type].pins.some((p) => p.name === name)) return false;
    pinPosition(module, name);
    return true;
  };
  ((json.wires ?? []) as unknown[]).forEach((wire, i) => {
    if (!Array.isArray(wire) || wire.length < 2) return errors.push(`Wire ${i + 1} must be like ["r1.b", "d1.anode"]`);
    const [from, to, color = "green", ...style] = wire;
    // a bend is a pair and a thickness a number, so both can be left out
    const bend = style.find((s) => Array.isArray(s));
    const width = style.find((s) => typeof s === "number");
    for (const pin of [from, to]) if (!exists(pin)) return errors.push(`Wire ${i + 1}: there is no pin ${JSON.stringify(pin)}`);
    if (!WIRE_COLORS.includes(color) && !isHex(color)) return errors.push(`Wire ${i + 1}: the colour must be one of ${WIRE_COLORS.join(", ")} or like #ff8800`);
    const isBend = Array.isArray(bend) && bend.length === 2 && bend.every((n) => typeof n === "number" && Math.abs(n) <= 100);
    if (style.some((s) => (Array.isArray(s) ? !isBend : typeof s !== "number"))) {
      return errors.push(`Wire ${i + 1}: after the colour come a bend of two numbers, like [0, 0], and a thickness`);
    }
    const [thin, thick] = WIRE_WIDTHS;
    if (width !== undefined && !(width >= thin && width <= thick)) return errors.push(`Wire ${i + 1}: the thickness must be from ${thin} to ${thick}`);
    const double = board.wires.some((w) => (w.from === from && w.to === to) || (w.from === to && w.to === from));
    if (from === to || double) return notes.push(`Wire ${i + 1} is ignored, it connects nothing new`);
    board = { ...board, wires: [...board.wires, { from, to, color: isHex(color) ? color.toLowerCase() : WIRE_COLORS.indexOf(color), ...(isBend ? { bend: bend as [number, number] } : {}), ...(width ? { width } : {}) }] };
  });
  if (errors.length) return failed();
  return { file: { board, name: typeof json.name === "string" && json.name.trim() ? json.name : "Circuit" }, errors, notes };
}
