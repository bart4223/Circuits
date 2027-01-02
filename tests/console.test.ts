import { test } from "node:test";
import assert from "node:assert/strict";
import { EMPTY, circuitOf, type Board } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { CATALOG } from "../src/core/catalog.ts";
import { COMMANDS, complete, execute, parseNumber, suggestion, type Host } from "../src/core/console.ts";
import { Simulation } from "../src/core/simulation.ts";

/** An app without a screen: the board and a simulation that follows it. */
function app() {
  let board: Board = EMPTY;
  let simulation = new Simulation(circuitOf(board));
  const asked: string[] = [];
  const reload = () => (simulation = new Simulation(circuitOf(board), simulation));
  const host: Host = {
    board: () => board,
    change(next, electric = true) { board = next; if (electric) reload(); },
    set(id, key, value) {
      board = { ...board, modules: board.modules.map((m) => (m.id === id ? { ...m, settings: { ...m.settings, [key]: value } } : m)) };
      simulation.set(id, key, value);
    },
    replace: (id) => simulation.replace(id),
    press: (id, down) => simulation.set(id, "pressed", down),
    async state() { for (let i = 0; i < 20; i++) simulation.step(1e-4); return simulation.state(); },
    middle: () => ({ x: 0, y: 0 }),
    undo: () => false,
    redo: () => false,
    fresh: async () => { board = EMPTY; reload(); return true; },
    save: async () => true,
    load: () => asked.push("load"),
    sample: async (id) => { asked.push(id); return true; },
    edit: () => asked.push("edit"),
    fit: () => asked.push("fit"),
    pause: (paused) => asked.push(`pause ${paused}`),
    speed: (value) => asked.push(`speed ${value}`),
    dark: (mode) => { asked.push(`dark ${mode}`); return mode ?? "on"; },
  };
  const run = async (...lines: string[]) => {
    const replies: string[] = [];
    for (const line of lines) {
      const reply = await execute(line, host);
      assert.ok(reply.ok, `${line}: ${reply.lines}`);
      replies.push(...reply.lines);
    }
    return replies;
  };
  const fails = async (line: string, message: RegExp) => {
    const before = board;
    const reply = await execute(line, host);
    assert.ok(!reply.ok, `${line} should fail`);
    assert.match(reply.lines[0], message);
    assert.equal(board, before, `${line} changed the board`);
  };
  return { run, fails, asked, board: () => board };
}

test("a circuit is built, measured and changed by commands", async () => {
  const { run, board } = app();
  await run(
    "add supply", "add resistor r1 330", "add led d1 red",
    "wire psu1.plus r1.a", "wire r1.b -> d1.anode", "wire d1.cathode psu1.minus",
    "set psu1.voltage 9v",
  );
  assert.match((await run("measure d1.anode d1.cathode"))[0], /: [12]\.\d{3} V$/);
  assert.deepEqual(await run("measure psu1.plus psu1.minus"), ["psu1.plus - psu1.minus: 8.989 V"]);
  await run("name r1 Series resistor", "set r1.ohms 4k7");
  assert.equal(board().modules[1].label, "Series resistor");
  assert.equal(board().modules[1].settings.ohms, 4700);
  assert.match((await run("list")).join("\n"), /r1 +resistor +"Series resistor" +ohms 4700/);
  assert.deepEqual(check(stringify(board(), "x")).errors, []);
  await run("unwire r1.b d1.anode");
  assert.equal(board().wires.length, 2);
  await run("unwire psu1.plus", "remove d1");
  assert.equal(board().wires.length, 0);
});

test("parts are plugged into a breadboard, and a held button closes", async () => {
  const { run, fails } = app();
  await run("add breadboard", "add supply", "add button", "add resistor 1k", "plug btn1 a5", "plug r1 c9");
  await run("wire psu1.plus bb1.tp1", "wire psu1.minus bb1.tn1", "wire bb1.tp5 bb1.b5", "wire bb1.tn13 bb1.e15");
  const voltage = async () => Number((await run("measure btn1.b"))[0].split(" ")[1]);
  await run("wire btn1.b r1.a", "wire r1.b bb1.tn20");
  assert.ok((await voltage()) < 0.1);
  await run("press btn1");
  assert.ok((await voltage()) > 8);
  await run("release btn1");
  assert.ok((await voltage()) < 0.1);
  await fails("plug r1 a5", /does not fit/);
  await fails("plug psu1 a5", /cannot be plugged/);
});

test("mistakes are explained and change nothing", async () => {
  const { run, fails } = app();
  await run("add led d1", "add supply");
  await fails("ad led", /did you mean "add"/);
  await fails("add ledd", /did you mean "led"/);
  await fails("add led d1", /already a d1/);
  await fails("add led d2 pink", /one of red/);
  await fails("remove d2", /did you mean "d1"/);
  await fails("wire d1.anod psu1.plus", /did you mean "anode"/);
  await fails("wire d1 psu1.plus", /needs a pin/);
  await fails("set psu1.volts 100", /goes from 0 to 30/);
  await fails("set psu1.on maybe", /on or off/);
  await fails("set d1.ohms 5", /has no setting/);
  await fails("speed 2", /Speeds/);
  await fails("remove", /Usage/);
});

test("numbers with units", () => {
  const cases: [string, string, number][] = [
    ["330", "ohms", 330], ["4k7", "ohms", 4700], ["4.7k", "ohms", 4700], ["1M", "ohms", 1e6], ["1m", "ohms", 1e6],
    ["10kohm", "ohms", 10000], ["100n", "farads", 1e-7], ["10uF", "farads", 1e-5], ["9v", "volts", 9],
    ["2kHz", "hz", 2000], ["20mA", "limit", 0.02], ["500m", "limit", 0.5], ["1,5", "volts", 1.5], ["-2V", "offset", -2], ["50%", "position", 50],
  ];
  for (const [text, key, value] of cases) assert.equal(parseNumber(text, key), value, text);
  for (const text of ["", "abc", "4k7k", "4.7k5", "10x"]) assert.throws(() => parseNumber(text), Error, text);
});

test("completion and suggestion come from the table and the board", async () => {
  const { run, board } = app();
  await run("add led d1", "add supply");
  assert.deepEqual(complete("unw", board()).candidates, ["unwire"]);
  assert.deepEqual(complete("add le", board()).candidates, ["led"]);
  assert.deepEqual(complete("wire d1.", board()).candidates, ["d1.anode", "d1.cathode"]);
  assert.deepEqual(complete("set d1.color bl", board()).candidates, ["blue"]);
  assert.deepEqual(complete("add led d2 ye", board()).candidates, ["yellow"]);
  assert.equal(suggestion("mea", board()), "sure");
  assert.equal(suggestion("remove ", board()), "");
});

test("help names every command and every type", async () => {
  const { run, asked } = app();
  const all = (await run("help")).join("\n");
  for (const command of COMMANDS) assert.ok(all.includes(command.usage), command.name);
  for (const type of Object.keys(CATALOG)) assert.ok((await run(`help ${type}`)).length, type);
  assert.match((await run("help 555")).join("\n"), /TRIG|trg/);
  await run("fit", "edit", "load", "pause", "speed 1/10", "sample blink", "new");
  assert.deepEqual(asked, ["fit", "edit", "load", "pause true", "speed 0.1", "blink"]);
});

test("dark mode is switched by command", async () => {
  const { run, fails, asked, board } = app();
  assert.deepEqual(await run("application.dark auto", "application.dark"), ["Dark mode: auto", "Dark mode: on"]);
  assert.deepEqual(asked, ["dark auto", "dark undefined"]);
  assert.deepEqual(complete("app", board()).candidates, ["application.dark"]);
  assert.deepEqual(complete("application.dark o", board()).candidates, ["on", "off"]);
  await fails("application.dark maybe", /on, off or auto/);
});

test("one contact of a DIP switch is set by itself", async () => {
  const a = app();
  await a.run("add dip4", "set dip1.s3 on");
  const dip = a.board().modules[0];
  assert.deepEqual([dip.settings.s1, dip.settings.s3], [false, true]);
});
