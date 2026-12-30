import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLight, referenceCurrent, type FirstLight } from "../src/core/circuits.ts";
import { compile } from "../src/core/netlist.ts";
import { createHost } from "../src/core/protocol.ts";
import { Simulation } from "../src/core/simulation.ts";

const circuit = (changes: Partial<FirstLight> = {}) => firstLight({ ohms: 330, on: true, open: false, short: false, ...changes });
const run = (simulation: Simulation, seconds: number) => {
  for (let i = 0; i < seconds * 1000; i++) simulation.step(0.001);
  return simulation.state();
};

test("wires join pins into nets, ground is net 0", () => {
  const { netlist, modules, loose } = compile(circuit());
  assert.equal(netlist.nets, 3);
  assert.deepEqual(modules.map((m) => m.nets), [[1, 0], [1, 2], [2, 0], [0]]);
  assert.deepEqual(loose, []);
});

test("loose pins are listed", () => {
  assert.deepEqual(compile(circuit({ open: true })).loose, ["d1.cathode"]);
});

test("mistakes in a circuit are named", () => {
  assert.throws(() => compile({ modules: [{ id: "x1", type: "valve" }], wires: [] }), /unknown module type valve/);
  assert.throws(() => compile({ modules: [], wires: [["a.b", "c.d"]] }), /unknown pin a\.b/);
});

test("first light matches the reference including the internal resistance", () => {
  const state = run(new Simulation(circuit()), 1);
  assert.ok(state.converged);
  assert.ok(Math.abs(state.modules.d1.current - referenceCurrent(9, 330.5)) < 1e-8);
  assert.equal(state.modules.d1.heat, 0);
  assert.deepEqual(state.warnings, []);
});

test("open and short circuit are reported", () => {
  assert.deepEqual(new Simulation(circuit({ open: true })).state().warnings, ["Open circuit: no current from psu1"]);
  assert.deepEqual(new Simulation(circuit({ short: true })).state().warnings, ["Short circuit at psu1"]);
  assert.deepEqual(new Simulation(circuit({ on: false })).state().warnings, []);
});

test("too small a resistor burns the LED, Replace brings a new one", () => {
  const simulation = new Simulation(circuit({ ohms: 47 }));
  assert.equal(run(simulation, 0.1).modules.d1.broken, undefined);
  const burnt = run(simulation, 0.5);
  assert.equal(burnt.modules.d1.broken, "current");
  assert.equal(burnt.modules.d1.current, 0);
  assert.equal(burnt.modules.r1.broken, undefined);
  assert.ok(burnt.warnings.includes("d1 burnt out (current)"));
  simulation.set("r1", "ohms", 330);
  simulation.replace("d1");
  assert.ok(run(simulation, 1).modules.d1.current > 0.02);
});

test("a short overload only warms a part, which cools down again", () => {
  const simulation = new Simulation(circuit({ ohms: 150 }));
  const warm = run(simulation, 0.3).modules.d1.heat;
  assert.ok(warm > 0 && warm < 1);
  simulation.set("r1", "ohms", 1000);
  assert.equal(run(simulation, 2).modules.d1.heat, 0);
});

test("a reversed LED breaks by its voltage", () => {
  const reversed = circuit();
  reversed.wires = [["psu1.plus", "r1.a"], ["r1.b", "d1.cathode"], ["d1.anode", "psu1.minus"], ["psu1.minus", "gnd1.gnd"]];
  assert.equal(run(new Simulation(reversed), 3).modules.d1.broken, "reverse voltage");
});

test("the host advances in steps and never catches up too much", () => {
  const host = createHost();
  host({ type: "load", circuit: circuit() });
  const response = host({ type: "tick", milliseconds: 5000 });
  assert.ok(response.type === "state" && Math.abs(response.state.time - 0.1) < 1e-9);
});

test("damage stays when the wiring changes, but not on a fresh load", () => {
  const host = createHost();
  host({ type: "load", circuit: circuit({ ohms: 47 }) });
  for (let i = 0; i < 6; i++) host({ type: "tick", milliseconds: 100 });
  const rewired = host({ type: "load", circuit: circuit({ ohms: 47, open: true }) });
  assert.ok(rewired.type === "state" && rewired.state.modules.d1.broken === "current");
  const fresh = host({ type: "load", circuit: circuit(), fresh: true });
  assert.ok(fresh.type === "state" && fresh.state.modules.d1.broken === undefined);
});

test("a resistor with both ends on one net changes nothing", () => {
  const bridged = circuit();
  bridged.modules.push({ id: "r2", type: "resistor", settings: { ohms: 10 } });
  bridged.wires.push(["r2.a", "r1.a"], ["r2.b", "r1.a"]);
  const state = new Simulation(bridged).state();
  assert.ok(Math.abs(state.modules.d1.current - referenceCurrent(9, 330.5)) < 1e-8);
});

test("an empty board runs", () => {
  const simulation = new Simulation({ modules: [], wires: [] });
  assert.deepEqual(run(simulation, 0.01).warnings, []);
});
