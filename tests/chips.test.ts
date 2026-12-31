import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf, isFree } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { DIGITS, SEGMENTS } from "../src/core/chips.ts";
import type { Circuit } from "../src/core/netlist.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

const sample = (id: string) => new Simulation(circuitOf(SAMPLES.find((s) => s.id === id)!.board));
const run = (simulation: Simulation, seconds: number, step = 1e-4) => {
  for (let i = 0; i < Math.round(seconds / step); i++) simulation.step(step);
  return simulation.state();
};
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);

test("the chip samples are free of overlaps and are kept in a file", () => {
  for (const id of ["timer", "chaser", "digit", "logic", "amplifier"]) {
    const { board } = SAMPLES.find((s) => s.id === id)!;
    for (const module of board.modules) assert.ok(isFree(board, module), `${id}: ${module.id} overlaps`);
    const { file, errors, notes } = check(stringify(board, id));
    assert.deepEqual([errors, notes], [[], []], id);
    assert.equal(stringify(file!.board, id), stringify(board, id));
  }
});

test("the 555 blinks in the time its resistors and capacitor give", () => {
  const simulation = sample("timer");
  const edges: number[] = [];
  let lit = simulation.state().modules.d1.current > 0.001;
  for (let i = 1; i <= 40000; i++) {
    simulation.step(1e-4);
    if (i % 10) continue;
    const now = simulation.state().modules.d1.current > 0.001;
    if (now && !lit) edges.push(i * 1e-4);
    lit = now;
  }
  assert.ok(edges.length >= 3, `${edges}`);
  near(edges[2] - edges[1], Math.LN2 * (10000 + 2 * 50000) * 1e-5, 0.03);
  // the knob changes how often the output switches
  const switches = (position: number) => {
    simulation.set("p1", "position", position);
    let count = 0, high = false;
    for (let i = 0; i < 300; i++) {
      const now = run(simulation, 0.01).modules.u1.volts[2] > 2.5;
      if (now !== high) count++;
      high = now;
    }
    return count;
  };
  const [one, other] = [switches(10), switches(90)];
  assert.ok(Math.max(one, other) > 3 * Math.min(one, other), `${one} and ${other}`);
  assert.deepEqual(Object.values(simulation.state().modules).filter((m) => m.broken), []);
});

test("the running light goes through five LEDs and starts again", () => {
  const simulation = sample("chaser");
  const seen: string[] = [];
  for (let i = 0; i < 100; i++) {
    const { modules } = run(simulation, 0.025);
    const on = [1, 2, 3, 4, 5].filter((n) => modules[`d${n}`].current > 0.003).join("");
    if (on !== seen.at(-1)) seen.push(on);
  }
  assert.match(seen.join(" "), /1 2 3 4 5 1 2 3 4 5/);
});

const shown = (glows: number[]) => SEGMENTS.filter((_, i) => glows[i] > 0.003).join("");

test("the counter shows the digits and Zero starts again", () => {
  const simulation = sample("digit");
  assert.equal(shown(simulation.state().modules.seg1.glows!), DIGITS[0]);
  run(simulation, 0.1);
  for (let n = 1; n <= 10; n++) {
    run(simulation, 0.45);
    // the glow is averaged since the last state, so look at a short time only
    assert.equal(shown(run(simulation, 0.05).modules.seg1.glows!), DIGITS[n % 10], `digit ${n}`);
  }
  run(simulation, 1);
  simulation.set("btn1", "pressed", true);
  run(simulation, 0.05);
  assert.equal(shown(run(simulation, 0.05).modules.seg1.glows!), DIGITS[0]);
});

test("the display in another colour takes less current and still counts", () => {
  const simulation = sample("digit");
  const current = () => run(simulation, 0.05).modules.seg1.glows![0];
  const red = current();
  simulation.set("seg1", "color", "blue");
  run(simulation, 0.01);
  current();
  const blue = current();
  assert.ok(blue > 0.001 && blue < red, `${blue} and ${red}`);
});

test("the four kinds of gate", () => {
  const truth: Record<string, string> = { "00": "1110", "08": "0001", "32": "0111", "86": "0110" };
  const simulation = sample("logic");
  for (const [kind, expected] of Object.entries(truth)) {
    simulation.set("u1", "kind", kind);
    const out = [[false, false], [false, true], [true, false], [true, true]].map(([a, b]) => {
      simulation.set("btn1", "pressed", a);
      simulation.set("btn2", "pressed", b);
      return run(simulation, 0.01).modules.d1.current > 0.003 ? "1" : "0";
    });
    assert.equal(out.join(""), expected, kind);
  }
});

test("the amplifier amplifies 3.2 times and cuts off at its supply", () => {
  const simulation = sample("amplifier");
  const span = () => {
    let low = Infinity, high = -Infinity;
    for (let i = 0; i < 100; i++) {
      const { modules, converged } = run(simulation, 0.005);
      assert.ok(converged);
      const [ch1, ch2, gnd] = modules.osc1.volts;
      if (modules.u1.volts[2] > 0.3) near(Math.min(7.8, 3.2 * (ch1 - gnd)), ch2 - gnd, 0.02);
      low = Math.min(low, ch2 - gnd);
      high = Math.max(high, ch2 - gnd);
    }
    return [low, high];
  };
  const [low, high] = span();
  near(low, 0.64, 0.02);
  near(high, 5.76, 0.02);
  simulation.set("gen1", "amplitude", 3);
  near(span()[1], 7.8, 0.02);
});

/** Supply, chip and what else is needed, wired directly. */
const bench = (modules: Circuit["modules"], wires: Circuit["wires"]) =>
  new Simulation({ modules: [{ id: "psu1", type: "supply", settings: { volts: 5 } }, ...modules], wires });
const power = (id: string, vcc = "vcc", gnd = "gnd"): Circuit["wires"] => [["psu1.plus", `${id}.${vcc}`], ["psu1.minus", `${id}.${gnd}`]];

test("an op-amp as comparator and as Schmitt trigger switches between its ends", () => {
  const simulation = bench(
    [{ id: "u1", type: "opamp" }, { id: "p1", type: "pot", settings: { position: 10 } },
      { id: "r1", type: "resistor", settings: { ohms: 10000 } }, { id: "r2", type: "resistor", settings: { ohms: 10000 } },
      { id: "r3", type: "resistor", settings: { ohms: 10000 } }],
    // half the supply plus a third of the output at the non-inverting input
    [...power("u1", "vp", "vm"), ["psu1.plus", "p1.a"], ["psu1.minus", "p1.b"], ["p1.wiper", "u1.inm"],
      ["psu1.plus", "r1.a"], ["r1.b", "u1.inp"], ["psu1.minus", "r2.a"], ["r2.b", "u1.inp"], ["u1.out", "r3.a"], ["r3.b", "u1.inp"]],
  );
  const out = (position: number) => {
    simulation.set("p1", "position", position);
    const { modules, converged } = run(simulation, 0.001);
    assert.ok(converged, `at ${position}`);
    return modules.u1.volts[5] > 2 ? "high" : "low";
  };
  // the wiper voltage rises as the position falls or rises, whichever way round: it has two thresholds
  const trail = [0, 50, 100, 50, 0].map(out);
  assert.equal(new Set(trail).size, 2, `${trail}`);
  assert.notEqual(trail[1], trail[3], `${trail}`);
});

test("two NAND gates hold a bit", () => {
  const simulation = bench(
    [{ id: "u1", type: "gate" }, { id: "s1", type: "switch" }, { id: "s2", type: "switch" },
      { id: "r1", type: "resistor", settings: { ohms: 10000 } }, { id: "r2", type: "resistor", settings: { ohms: 10000 } }],
    [...power("u1"), ["psu1.plus", "r1.a"], ["r1.b", "u1.a1"], ["psu1.plus", "r2.a"], ["r2.b", "u1.b2"],
      ["u1.a1", "s1.a"], ["s1.b", "psu1.minus"], ["u1.b2", "s2.a"], ["s2.b", "psu1.minus"],
      ["u1.y1", "u1.a2"], ["u1.y2", "u1.b1"]],
  );
  const q = () => run(simulation, 0.001).modules.u1.volts[2] > 2.5;
  const first = q();
  assert.equal(q(), first);
  for (const [button, value] of [["s1", true], ["s2", false], ["s1", true]] as const) {
    simulation.set(button, "closed", true);
    assert.equal(q(), value);
    simulation.set(button, "closed", false);
    assert.equal(q(), value);
  }
});

test("too much voltage or the wrong way round destroys a chip", () => {
  const burnt = (volts: number, reversed = false) => {
    const simulation = new Simulation({
      modules: [{ id: "psu1", type: "supply", settings: { volts, limit: 3 } }, { id: "u1", type: "gate" }],
      wires: reversed ? [["psu1.plus", "u1.gnd"], ["psu1.minus", "u1.vcc"]] : power("u1"),
    });
    return run(simulation, 3).modules.u1.broken;
  };
  assert.equal(burnt(5), undefined);
  assert.equal(burnt(12), "voltage");
  assert.equal(burnt(5, true), "reverse voltage");
});
