import assert from "node:assert/strict";
import { test } from "node:test";
import { referenceCurrent, resistorGrid } from "../src/core/circuits.ts";
import { colorRings, e12 } from "../src/core/colorcode.ts";
import { RED_LED } from "../src/core/led.ts";
import { plan, solvePlanned } from "../src/core/linear.ts";
import { solve, Solver, type Element } from "../src/core/solver.ts";

const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

const loop = (volts: number, ohms: number): Element[] => [
  { kind: "source", plus: 1, minus: 0, volts, ohms: 1e-3 },
  { kind: "resistor", a: 1, b: 2, ohms },
  { kind: "diode", anode: 2, cathode: 0, model: RED_LED },
];

test("planned elimination, with entries that fill up", () => {
  // a ring of four unknowns creates new entries while solving
  const a = new Float64Array([4, -1, 0, -1, -1, 4, -1, 0, 0, -1, 4, -1, -1, 0, -1, 4]);
  const b = new Float64Array([-2, 4, 6, 12]);
  solvePlanned(plan(4, [[0, 1], [1, 2], [2, 3], [3, 0]]), a, b);
  [1, 2, 3, 4].forEach((value, i) => near(b[i], value, 1e-12));
});

test("voltage divider", () => {
  const s = solve({ nets: 3, elements: [
    { kind: "source", plus: 1, minus: 0, volts: 9, ohms: 1e-3 },
    { kind: "resistor", a: 1, b: 2, ohms: 2000 },
    { kind: "resistor", a: 2, b: 0, ohms: 1000 },
  ] });
  near(s.volts[2], 3, 1e-5);
  near(s.currents[0], 0.003, 1e-8);
});

test("parallel resistors behind a source with internal resistance", () => {
  const s = solve({ nets: 2, elements: [
    { kind: "source", plus: 1, minus: 0, volts: 10, ohms: 50 },
    { kind: "resistor", a: 1, b: 0, ohms: 100 },
    { kind: "resistor", a: 1, b: 0, ohms: 100 },
  ] });
  near(s.volts[1], 5, 1e-8);
  near(s.currents[0], 0.1, 1e-9);
});

test("current source and switch", () => {
  const elements: Element[] = [
    { kind: "current", from: 0, to: 1, amps: 0.002 },
    { kind: "resistor", a: 1, b: 0, ohms: 1000 },
    { kind: "switch", a: 1, b: 0, closed: false },
  ];
  const solver = new Solver({ nets: 2, elements });
  near(solver.solve().volts[1], 2, 1e-8);
  (elements[2] as { closed: boolean }).closed = true;
  near(solver.solve().volts[1], 0.00002, 1e-7);
});

test("LED current matches the reference from 47 ohm to 10 kohm", () => {
  for (const ohms of e12(47, 10000)) {
    const s = solve({ nets: 3, elements: loop(9, ohms) });
    assert.ok(s.converged, `not converged at ${ohms}`);
    near(s.currents[2], referenceCurrent(9, ohms + 1e-3), 1e-8);
    near(s.currents[0], s.currents[1], 1e-9);
  }
});

test("a reversed or unpowered LED stays dark", () => {
  near(solve({ nets: 3, elements: loop(-9, 330) }).currents[2], 0, 1e-10);
  near(solve({ nets: 3, elements: loop(0, 330) }).currents[2], 0, 1e-12);
});

test("grid of 100 nets converges and a second solve is quicker", () => {
  const solver = new Solver(resistorGrid(10, 9));
  const cold = solver.solve().iterations;
  assert.equal(solver.netlist.nets, 101);
  assert.ok(solver.solution.converged);
  assert.ok(solver.solve().iterations < cold);
  // what flows out of the supply ends up in the LEDs and the last resistor
  const { netlist: { elements }, solution: { currents } } = solver;
  const out = elements.reduce((sum, e, i) => sum + (e.kind === "diode" || ("b" in e && e.b === 0) ? currents[i] : 0), 0);
  near(out, currents[0], 1e-8);
});

test("colour rings", () => {
  assert.deepEqual(colorRings(330), ["orange", "orange", "brown", "gold"]);
  assert.deepEqual(colorRings(47), ["yellow", "violet", "black", "gold"]);
  assert.deepEqual(colorRings(10000), ["brown", "black", "orange", "gold"]);
});
