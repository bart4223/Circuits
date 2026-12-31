import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { ldrOhms } from "../src/core/catalog.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";
import { solve, TRANSISTOR, type Element } from "../src/core/solver.ts";

const sample = (id: string) => new Simulation(circuitOf(SAMPLES.find((s) => s.id === id)!.board));
const run = (simulation: Simulation, seconds: number, step = 1e-4) => {
  for (let i = 0; i < Math.round(seconds / step); i++) simulation.step(step);
  return simulation.state();
};
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);

/** Nets: 1 supply, 2 base, 3 collector. A PNP gets the same circuit with all voltages the other way round. */
const amplifier = (sign: 1 | -1, baseOhms: number) => {
  const elements: Element[] = [
    { kind: "source", plus: 1, minus: 0, volts: 5 * sign, ohms: 0.01 },
    { kind: "resistor", a: 1, b: 2, ohms: baseOhms },
    { kind: "resistor", a: 1, b: 3, ohms: 1000 },
    { kind: "transistor", c: 3, b: 2, e: 0, sign },
  ];
  return solve({ nets: 4, elements });
};

test("a transistor amplifies its base current, NPN and PNP alike", () => {
  for (const sign of [1, -1] as const) {
    const solution = amplifier(sign, 1e6);
    assert.ok(solution.converged);
    const baseCurrent = (5 * sign - solution.volts[2]) / 1e6;
    near(solution.currents[3] / baseCurrent, TRANSISTOR.forward, 0.1);
    near(solution.volts[3], sign * (5 - 1000 * Math.abs(solution.currents[3])), 0.001);
  }
});

test("with much base current it saturates", () => {
  for (const sign of [1, -1] as const) {
    const solution = amplifier(sign, 10000);
    assert.ok(solution.converged);
    near(solution.volts[3], sign * 0.1, 0.1);
    near(Math.abs(solution.currents[3]), 0.0049, 0.0002);
  }
});

test("the button switches the LED through the transistor", () => {
  const simulation = sample("transistor");
  near(run(simulation, 0.1).modules.d1.current, 0, 1e-6);
  simulation.set("btn1", "pressed", true);
  const state = run(simulation, 0.1);
  assert.ok(state.converged && state.modules.d1.current > 0.007);
});

test("the night light comes on in the dark", () => {
  const simulation = sample("nightlight");
  assert.ok(run(simulation, 0.1).modules.d1.current < 1e-4);
  simulation.set("ldr1", "light", 0);
  assert.ok(run(simulation, 0.1).modules.d1.current > 0.007);
  near(ldrOhms(0), 1e6, 1);
  near(ldrOhms(100), 200, 1e-6);
});

test("the two transistors take turns, and nothing breaks", () => {
  const simulation = sample("flipflop");
  let changes = 0;
  let lit = "";
  for (let i = 0; i < 100; i++) {
    const { modules, converged } = run(simulation, 0.05);
    assert.ok(converged);
    const now = modules.d1.current > modules.d2.current ? "left" : "right";
    if (now !== lit) changes++;
    lit = now;
  }
  assert.ok(changes >= 8, `${changes} changes in 5 s`);
  assert.deepEqual(Object.values(simulation.state().modules).filter((m) => m.broken), []);
});

test("the diode lets the positive half through, the capacitor holds it", () => {
  const simulation = sample("rectifier");
  run(simulation, 1);
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < 50; i++) {
    const { volts } = run(simulation, 0.01).modules.r1;
    low = Math.min(low, volts[0] - volts[1]);
    high = Math.max(high, volts[0] - volts[1]);
  }
  assert.ok(low > 0.2 && high < 3.6 && high > 2.5, `${low} to ${high}`);
});

test("too much base current destroys a transistor", () => {
  const simulation = new Simulation({
    modules: [{ id: "psu1", type: "supply", settings: { volts: 5, limit: 3 } }, { id: "q1", type: "npn" }],
    wires: [["psu1.plus", "q1.b"], ["psu1.minus", "q1.e"]],
  });
  assert.equal(run(simulation, 1).modules.q1.broken, "current");
});

test("the new parts are kept in a file", () => {
  for (const id of ["rectifier", "transistor", "nightlight", "flipflop"]) {
    const { board, name } = SAMPLES.find((s) => s.id === id)!;
    const { file, errors, notes } = check(stringify(board, name));
    assert.deepEqual([errors, notes], [[], []], id);
    assert.equal(stringify(file!.board, name), stringify(board, name));
  }
});
