import { test } from "node:test";
import assert from "node:assert/strict";
import type { Circuit } from "../src/core/netlist.ts";
import { Flow } from "../src/core/flow.ts";
import { Simulation } from "../src/core/simulation.ts";
import { circuitOf, pinPosition, sizeOf } from "../src/core/board.ts";
import { CATALOG } from "../src/core/catalog.ts";
import { ledColor } from "../src/core/led.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { SAMPLES } from "../src/core/samples.ts";

const run = (simulation: Simulation, seconds: number, step = 1e-4) => {
  for (let i = 0; i < Math.round(seconds / step); i++) simulation.step(step);
  return simulation.state();
};
const near = (value: number, wanted: number, by: number) => assert.ok(Math.abs(value - wanted) <= by, `${value} is not ${wanted}`);

/** A supply with one part between its poles. */
const across = (type: string, volts: number, settings = {}, pins = ["a", "b"]): Circuit => ({
  modules: [{ id: "psu1", type: "supply", settings: { volts, limit: 3 } }, { id: "x", type, settings }],
  wires: [["psu1.plus", `x.${pins[0]}`], [`x.${pins[1]}`, "psu1.minus"]],
});

test("a lamp draws more while it is cold and then glows", () => {
  const simulation = new Simulation(across("lamp", 6));
  const cold = -(-simulation.state().modules.x.current);
  assert.ok(cold > 0.3, `${cold}`);
  const state = run(simulation, 0.5);
  near(state.modules.x.current, 0.099, 0.005);
  near(state.modules.x.glow!, 1, 0.05);
  assert.deepEqual(state.warnings, []);
});

test("a lamp at too high a voltage warns and then burns out", () => {
  const simulation = new Simulation(across("lamp", 12));
  const warm = run(simulation, 0.6);
  assert.equal(warm.modules.x.overload?.what, "power");
  assert.match(warm.warnings.join(), /x is overloaded \(power, \d+ %\) and gets hot/);
  const burnt = run(simulation, 4);
  assert.equal(burnt.modules.x.broken, "power");
  assert.equal(burnt.modules.x.glow, 0);
  assert.equal(burnt.modules.x.overload, undefined);
  simulation.replace("x");
  assert.equal(simulation.state().modules.x.broken, undefined);
});

test("an active buzzer sounds with the right polarity only", () => {
  const sound = (pins: string[]) => run(new Simulation(across("buzzer", 5, {}, pins)), 0.1).modules.x.sound!;
  assert.equal(sound(["plus", "minus"]).hz, 2300);
  near(sound(["plus", "minus"]).level, 1, 0.02);
  assert.equal(sound(["minus", "plus"]).level, 0);
});

test("a passive buzzer sounds with the frequency of the generator", () => {
  const simulation = new Simulation({
    modules: [{ id: "gen1", type: "generator", settings: { hz: 440 } }, { id: "bz1", type: "buzzer", settings: { sound: "passive" } }],
    wires: [["gen1.out", "bz1.plus"], ["bz1.minus", "gen1.gnd"]],
  });
  const state = run(simulation, 0.5, 1 / (440 * 40));
  near(state.modules.bz1.sound!.hz, 440, 10);
  assert.ok(state.modules.bz1.sound!.level > 0.3);
  simulation.set("gen1", "on", false);
  run(simulation, 0.5);
  assert.equal(run(simulation, 0.5).modules.bz1.sound!.level, 0);
});

test("a motor speeds up, takes less current and turns backwards the other way round", () => {
  const simulation = new Simulation(across("motor", 6, {}, ["plus", "minus"]));
  near(simulation.state().modules.x.current, 0.29, 0.02);
  const state = run(simulation, 2);
  near(state.modules.x.speed!, 0.93, 0.03);
  near(state.modules.x.current, 0.02, 0.003);
  assert.notEqual(state.modules.x.angle, 0);
  assert.ok(run(new Simulation(across("motor", 6, {}, ["minus", "plus"])), 2).modules.x.speed! < -0.9);
});

test("a braked motor needs more current, a blocked one burns out", () => {
  const braked = run(new Simulation(across("motor", 6, { load: 25 }, ["plus", "minus"])), 2);
  near(braked.modules.x.current, 0.12, 0.005);
  const blocked = new Simulation(across("motor", 6, { load: 100 }, ["plus", "minus"]));
  const state = run(blocked, 2);
  assert.equal(state.modules.x.speed, 0);
  assert.equal(state.modules.x.overload?.what, "power");
  assert.equal(run(blocked, 7).modules.x.broken, "power");
});

test("switch, button and generator stand only so much", () => {
  const short = (type: string, key: string) => run(new Simulation(across(type, 9, { [key]: true })), 2).modules.x;
  assert.equal(short("switch", "closed").broken, "current");
  assert.equal(short("button", "pressed").broken, "current");
  const generator = run(new Simulation({
    modules: [{ id: "gen1", type: "generator", settings: { wave: "square", hz: 1, amplitude: 10, offset: 10 } }],
    wires: [["gen1.out", "gen1.gnd"]],
  }), 2);
  assert.equal(generator.modules.gen1.broken, "current");
});

test("every wire knows its current, also where two share a net", () => {
  const state = run(new Simulation({
    modules: [
      { id: "psu1", type: "supply", settings: { volts: 10, ohms: 0.01 } },
      { id: "r1", type: "resistor", settings: { ohms: 1000 } }, { id: "r2", type: "resistor", settings: { ohms: 500 } },
    ],
    // r2 is fed from r1, not from the supply
    wires: [["psu1.plus", "r1.a"], ["r1.a", "r2.a"], ["r1.b", "psu1.minus"], ["psu1.minus", "r2.b"]],
  }), 0.01);
  [0.03, 0.02, 0.01, -0.02].forEach((amps, i) => near(state.wires[i], amps, 1e-4));
});

test("the current splits between parallel ways", () => {
  // two wires side by side share what goes from pin 0 to pin 1
  assert.deepEqual(new Flow(2, [], [[0, 1], [0, 1]]).currents([1, -1]), [0.5, 0.5]);
  // pins joined inside a module are one node
  assert.deepEqual(new Flow(4, [[1, 2]], [[0, 1], [2, 3]]).currents([1, 0, 0, -1]), [1, 1]);
});

test("no sample hurts a part, also with its switches closed and buttons held", () => {
  for (const { id, board } of SAMPLES) {
    if (id === "burn") continue;
    const simulation = new Simulation(circuitOf(board));
    for (const m of board.modules) {
      if (m.type === "switch") simulation.set(m.id, "closed", true);
      if (m.type === "button") simulation.set(m.id, "pressed", true);
    }
    const state = run(simulation, 1.5);
    assert.deepEqual(state.warnings.filter((w) => /overloaded|burnt/.test(w)), [], id);
  }
});

test("a motor sounds higher and louder the faster it turns", () => {
  const heard = (volts: number) => run(new Simulation(across("motor", volts, {}, ["plus", "minus"])), 2).modules.x.sound!;
  const [slow, fast] = [heard(3), heard(6)];
  assert.equal(slow.voice, "motor");
  assert.ok(fast.hz > slow.hz && fast.level > slow.level && slow.level > 0);
  assert.equal(heard(0).level, 0);
});

test("a motor can be drawn larger, turned or not", () => {
  for (const rotation of [0, 1] as const) {
    const module = { id: "m1", type: "motor", x: 0, y: 0, rotation, settings: { load: 0, size: 2 } };
    const size = sizeOf(module);
    assert.deepEqual(size, rotation ? { width: 8, height: 12 } : { width: 12, height: 8 });
    for (const name of ["plus", "minus"]) {
      const pin = pinPosition(module, name);
      assert.ok(pin.x >= 0 && pin.x <= size.width && pin.y >= 0 && pin.y <= size.height);
    }
  }
});

test("the sockets of a motor can trade places, its colour is a setting", () => {
  const module = { id: "m1", type: "motor", x: 0, y: 0, rotation: 0 as const, settings: { load: 0, size: 1, paint: "blue", swapped: false } };
  const swapped = { ...module, settings: { ...module.settings, swapped: true } };
  assert.deepEqual(pinPosition(swapped, "plus"), pinPosition(module, "minus"));
  const text = stringify({ modules: [swapped], wires: [] }, "m");
  assert.deepEqual(check(text).file!.board.modules[0].settings, swapped.settings);
  assert.ok(check(text.replace("blue", "pink")).errors.length || check(text.replace("blue", "pink")).notes.length);
});

test("switch and button can be coloured, the button stays red unless said otherwise", () => {
  assert.equal(CATALOG.button.settings.paint, "red");
  assert.equal(CATALOG.switch.settings.paint, "grey");
  assert.equal(CATALOG.buzzer.settings.paint, "black");
});

test("any colour can be chosen, an LED then behaves like the closest usual one", () => {
  assert.deepEqual(["#ff2200", "#ffcc00", "#20e040", "#3070ff", "#f8f8f0", "#aa22ff", "blue"].map(ledColor),
    ["red", "yellow", "green", "blue", "white", "blue", "blue"]);
  const board = {
    modules: [{ id: "d1", type: "led", x: 0, y: 0, rotation: 0 as const, settings: { ...CATALOG.led.settings, color: "#ff8800" } },
      { id: "s1", type: "switch", x: 0, y: 6, rotation: 0 as const, settings: { ...CATALOG.switch.settings, paint: "#123456" } }],
    wires: [{ from: "d1.anode", to: "s1.a", color: "#abcdef" }],
  };
  const read = check(stringify(board, "c"));
  assert.deepEqual(read.errors, []);
  assert.deepEqual(read.file!.board, board);
  assert.ok(check(stringify(board, "c").replace("#abcdef", "#abc")).errors.length);
});
