import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import type { Circuit } from "../src/core/netlist.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

/** A sine through switch 1 into 10 kΩ, its control at the supply or at 0 V. */
const through = (closed: boolean, offset = 2.5, supply = 5): Circuit => ({
  modules: [
    { id: "p", type: "supply", settings: { volts: supply, limit: 1, ohms: 0.5, on: true } },
    { id: "g", type: "generator", settings: { wave: "sine", hz: 100, amplitude: 2, offset, on: true } },
    { id: "u", type: "analog", settings: {} },
    { id: "r", type: "resistor", settings: { ohms: 10000, watts: 0.25 } },
  ],
  wires: [["p.plus", "u.vcc"], ["p.minus", "u.gnd"], ["g.gnd", "u.gnd"], ["g.out", "u.y1"], ["u.z1", "r.a"], ["r.b", "u.gnd"],
    ["u.e1", closed ? "u.vcc" : "u.gnd"]],
});
/** The lowest and highest voltage at a pin during the last period of the sine. */
const range = (circuit: Circuit, id = "r") => {
  const simulation = new Simulation(circuit);
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < 400; i++) {
    simulation.step(1e-4);
    if (i < 200) continue;
    const v = simulation.state().modules[id].volts[0];
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  return { min, max, simulation };
};

test("a sine passes a closed switch nearly unchanged", () => {
  const { min, max } = range(through(true));
  assert.ok(Math.abs(min - 0.5) < 0.05 && Math.abs(max - 4.5) < 0.05, `${min} ${max}`);
});

test("nothing passes an open switch", () => {
  const { min, max } = range(through(false));
  assert.ok(Math.abs(min) < 0.01 && Math.abs(max) < 0.01, `${min} ${max}`);
});

test("it works in both directions", () => {
  const circuit = through(true);
  circuit.wires = circuit.wires.map(([a, b]) => [a.replace("y1", "zz").replace("z1", "y1").replace("zz", "z1"), b.replace("z1", "y1") === b ? b.replace("y1", "z1") : b.replace("z1", "y1")]);
  assert.ok(range(circuit).max > 4.4);
});

test("without enough supply every switch stays open", () => {
  assert.ok(range(through(true, 2.5, 0)).max < 1);
});

test("more than 10 V burns the chip", () => {
  const simulation = new Simulation(through(true, 2.5, 15));
  for (let i = 0; i < 3000; i++) simulation.step(1e-3);
  assert.equal(simulation.state().modules.u.broken, "voltage");
});

test("too much current through a switch burns the chip", () => {
  const circuit = through(true, 4);
  circuit.modules[1].settings!.amplitude = 0;
  circuit.modules[3].settings!.ohms = 47;
  const simulation = new Simulation(circuit);
  for (let i = 0; i < 20000; i++) simulation.step(1e-3);
  assert.equal(simulation.state().modules.u.broken, "current");
});

const { board, name } = SAMPLES.find((s) => s.id === "pitches")!;
const pitch = (on: number[]) => {
  const circuit = circuitOf(board);
  const dip = circuit.modules.find((m) => m.id === "dip1")!;
  dip.settings = { ...dip.settings, ...Object.fromEntries([1, 2, 3, 4].map((n) => [`s${n}`, on.includes(n)])) };
  const simulation = new Simulation(circuit);
  let high: boolean | undefined, edges = 0;
  for (let i = 0; i < 6000; i++) {
    simulation.step(5e-5);
    if (i < 1000) continue;
    const now = simulation.state().modules.bz1.volts[0] > 2.5;
    if (now && high === false) edges++;
    high = now;
  }
  assert.deepEqual(Object.entries(simulation.state().modules).filter(([, m]) => m.broken), []);
  return edges / 0.25;
};

test("every lever of the sample gives its own pitch", () => {
  const tones = [[1], [2], [3], [4], [3, 4], []].map(pitch);
  console.log(tones);
  assert.ok(tones[0] > 100 && tones[0] < tones[1] && tones[1] < tones[2] && tones[2] < tones[3] && tones[3] < tones[4]);
  assert.equal(tones[5], 0);
});

test("the sample is kept in a file", () => {
  const { errors, notes } = check(stringify(board, name));
  assert.deepEqual([errors, notes], [[], []]);
});
