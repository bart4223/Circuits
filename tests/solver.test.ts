import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLight, referenceCurrent, resistorGrid } from "../src/core/circuits.ts";
import { colorRings, e12 } from "../src/core/colorcode.ts";
import { solveLinear } from "../src/core/linear.ts";
import { handle } from "../src/core/protocol.ts";
import { solve } from "../src/core/solver.ts";

const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

test("linear system, with a zero on the diagonal", () => {
  const b = new Float64Array([4, 5]);
  assert.ok(solveLinear(new Float64Array([0, 2, 1, 1]), b, 2));
  near(b[0], 3);
  near(b[1], 2);
});

test("linear system without a unique solution", () => {
  assert.equal(solveLinear(new Float64Array([1, 1, 1, 1]), new Float64Array([1, 2]), 2), false);
});

test("voltage divider", () => {
  const s = solve({ nets: 3, elements: [
    { kind: "source", plus: 1, minus: 0, volts: 9 },
    { kind: "resistor", a: 1, b: 2, ohms: 2000 },
    { kind: "resistor", a: 2, b: 0, ohms: 1000 },
  ] });
  near(s.volts[2], 3, 1e-6);
  near(s.currents[0], 0.003, 1e-9);
});

test("LED current matches the reference from 47 ohm to 10 kohm", () => {
  for (const ohms of e12(47, 10000)) {
    const s = solve(firstLight(9, ohms));
    assert.ok(s.converged, `not converged at ${ohms}`);
    near(s.currents[2], referenceCurrent(9, ohms), 1e-8);
    near(s.currents[0], s.currents[1], 1e-9);
  }
});

test("330 ohm at 9 V: about 21 mA and 2 V", () => {
  const s = solve(firstLight(9, 330));
  near(s.currents[2], 0.0212, 0.0005);
  near(s.volts[2], 2.0, 0.05);
});

test("a reversed or unpowered LED stays dark", () => {
  near(solve(firstLight(-9, 330)).currents[2], 0, 1e-10);
  near(solve(firstLight(0, 330)).currents[2], 0, 1e-12);
});

test("grid of 100 nets converges and a warm start is quicker", () => {
  const grid = resistorGrid(10, 9);
  const cold = solve(grid);
  assert.equal(grid.nets, 101);
  assert.ok(cold.converged);
  const warm = solve(grid, cold);
  assert.ok(warm.converged && warm.iterations < cold.iterations);
});

test("colour rings", () => {
  assert.deepEqual(colorRings(330), ["orange", "orange", "brown", "gold"]);
  assert.deepEqual(colorRings(47), ["yellow", "violet", "black", "gold"]);
  assert.deepEqual(colorRings(10000), ["brown", "black", "orange", "gold"]);
});

test("speed test stops after the given time", () => {
  let time = 0;
  const result = handle({ type: "speed", side: 3, milliseconds: 100 }, () => (time += 10));
  assert.ok(result.type === "speed" && result.solves === 10 && result.converged);
});
