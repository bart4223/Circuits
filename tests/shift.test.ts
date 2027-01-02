import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import type { Circuit } from "../src/core/netlist.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { schematic } from "../src/core/schematic.ts";
import { Simulation, type State } from "../src/core/simulation.ts";

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!;
const run = (simulation: Simulation, seconds: number, step = 1e-3) => {
  for (let i = 0; i < Math.round(seconds / step); i++) simulation.step(step);
  return simulation.state();
};
/** "1" for a lit segment, from A to H. */
const lit = (state: State, bar: string) => state.modules[bar].glows!.map((amps) => (amps > 0.002 ? 1 : 0)).join("");
const burnt = (state: State) => state.warnings.filter((w) => w.includes("burnt"));

function byHand() {
  const simulation = new Simulation(circuitOf(sample("shift").board));
  const press = (id: string, down = true) => { simulation.set(id, "pressed", down); run(simulation, 0.01); };
  const pulse = (id: string) => { press(id); press(id, false); };
  /** btn1 is Data, btn2 Clock, btn3 Latch. */
  const shift = (bit: number) => { press("btn1", !!bit); pulse("btn2"); };
  const show = () => { pulse("btn3"); return run(simulation, 0.02); };
  return { simulation, shift, show, pulse };
}

test("a byte shifted in by hand appears with the latch and passes on to the second chip", () => {
  const { simulation, shift, show } = byHand();
  const byte = [1, 0, 1, 1, 0, 0, 1, 0];
  byte.forEach(shift);
  // nothing before the latch
  assert.equal(lit(run(simulation, 0.02), "bar1"), "00000000");
  const first = show();
  const shown = [...byte].reverse().join("");
  assert.equal(lit(first, "bar1"), shown);
  assert.equal(lit(first, "bar2"), "00000000");
  assert.deepEqual(first.modules.u1.rows, [["Shift A→H", shown], ["Output A→H", shown]]);
  for (let i = 0; i < 8; i++) shift(0);
  const second = show();
  assert.equal(lit(second, "bar1"), "00000000");
  assert.equal(lit(second, "bar2"), shown);
  assert.deepEqual(burnt(second), []);
});

test("the running pattern fills both bars and empties them again, and nothing is overloaded", () => {
  const simulation = new Simulation(circuitOf(sample("shift-run").board));
  const seen = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const state = run(simulation, 0.125);
    seen.add(lit(state, "bar1") + lit(state, "bar2"));
    assert.deepEqual(state.warnings.filter((w) => w.includes("overloaded") || w.includes("burnt")), []);
  }
  assert.ok(seen.has("1".repeat(16)), [...seen].join(" "));
  assert.ok(seen.has("0".repeat(16)));
  assert.ok(seen.has("1".repeat(8) + "0".repeat(8)));
});

test("Reset empties both shift registers, the next Latch switches the LEDs off", () => {
  const { shift, show, pulse, simulation } = byHand();
  for (let i = 0; i < 12; i++) shift(1);
  assert.equal(lit(show(), "bar1") + lit(simulation.state(), "bar2"), "1".repeat(8) + "1".repeat(4) + "0".repeat(4));
  pulse("btn4");
  const cleared = run(simulation, 0.02);
  assert.equal(cleared.modules.u1.rows![0][1] + cleared.modules.u2.rows![0][1], "0".repeat(16));
  assert.equal(lit(cleared, "bar1"), "1".repeat(8));
  assert.equal(lit(show(), "bar1") + lit(simulation.state(), "bar2"), "0".repeat(16));
});

const single = (ohms: number): Circuit => ({
  modules: [
    { id: "p", type: "supply", settings: { volts: 5, limit: 1, ohms: 0.5, on: true } },
    { id: "bar", type: "bar10", settings: { color: "red" } },
    { id: "r", type: "resistor", settings: { ohms, watts: 100 } },
  ],
  wires: [["p.plus", "r.a"], ["r.b", "bar.a3"], ["bar.k3", "p.minus"]],
});

test("one segment burns out on its own and can be replaced", () => {
  const simulation = new Simulation(single(47));
  const state = run(simulation, 3);
  assert.deepEqual(state.modules.bar.burnt!.map((b, i) => (b ? i : -1)).filter((i) => i >= 0), [2]);
  assert.equal(state.modules.bar.broken, undefined);
  assert.deepEqual(burnt(state), ["bar segment 3 burnt out (current)"]);
  // it stays burnt when the wiring changes
  assert.ok(new Simulation(single(47), simulation).state().modules.bar.burnt![2]);
  simulation.set("bar", "color", "green");
  assert.equal(run(simulation, 0.1).modules.bar.glows![2], 0);
  simulation.replace("bar");
  assert.ok(simulation.state().modules.bar.burnt!.every((b) => !b));
});

test("more than 70 mA from all outputs together burns the shift register", () => {
  const circuit = circuitOf(sample("shift-run").board);
  for (const m of circuit.modules) if (m.type === "resistor" && m.id.startsWith("r1")) m.settings!.ohms = 150;
  const state = run(new Simulation(circuit), 20);
  assert.equal(state.modules.u1.broken, "current");
  assert.equal(state.modules.u2.broken, undefined);
});

test("the samples are kept in a file and drawn as blocks", () => {
  for (const id of ["shift", "shift-run"]) {
    const { board, name } = sample(id);
    const { errors, notes } = check(stringify(board, name));
    assert.deepEqual([errors, notes], [[], []], id);
    const blocks = schematic(circuitOf(board)).blocks.map((b) => b.id);
    assert.ok(["u1", "u2", "bar1", "bar2"].every((b) => blocks.includes(b)), blocks.join());
  }
});
