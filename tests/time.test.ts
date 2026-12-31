import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { wave } from "../src/core/catalog.ts";
import { createHost, MAX_STEPS, STEP } from "../src/core/protocol.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { POINTS, Simulation } from "../src/core/simulation.ts";

const sample = (id: string) => new Simulation(circuitOf(SAMPLES.find((s) => s.id === id)!.board));
const run = (simulation: Simulation, seconds: number, step = 1e-4) => {
  for (let i = 0; i < Math.round(seconds / step); i++) simulation.step(step);
  return simulation.state();
};
const near = (actual: number, expected: number, tolerance: number) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
const across = (state: ReturnType<Simulation["state"]>, id: string) => state.modules[id].volts[0] - state.modules[id].volts[1];

test("a capacitor charges with the time constant of its resistors", () => {
  const simulation = sample("charge");
  near(across(run(simulation, 0.1), "c1"), 0, 0.001);
  simulation.set("s1", "closed", true);
  // 10 kΩ and 47 kΩ in parallel charge 100 µF towards 47/57 of 9 V
  const final = 9 * 47 / 57;
  const tau = (10000 * 47000 / 57000) * 1e-4;
  near(across(run(simulation, tau), "c1"), final * (1 - Math.exp(-1)), 0.02);
  const charged = across(run(simulation, 6), "c1");
  near(charged, final, 0.02);
  // and empties through the 47 kΩ alone
  simulation.set("s1", "closed", false);
  // the two 10 MΩ inputs of the scope take a little along
  near(across(run(simulation, 4.7), "c1"), charged * Math.exp(-1), 0.04);
});

test("the charge survives a change of the wiring", () => {
  const simulation = sample("charge");
  simulation.set("s1", "closed", true);
  const before = across(run(simulation, 1), "c1");
  const board = SAMPLES.find((s) => s.id === "charge")!.board;
  const next = new Simulation(circuitOf({ ...board, wires: board.wires.filter((w) => !w.from.startsWith("osc1")) }), simulation);
  near(across(next.state(), "c1"), before, 0.01);
});

test("the capacitor keeps the LED glowing after the button is let go", () => {
  const simulation = sample("afterglow");
  near(run(simulation, 0.1).modules.d1.current, 0, 1e-6);
  simulation.set("btn1", "pressed", true);
  assert.ok(run(simulation, 0.5).modules.d1.current > 0.005);
  simulation.set("btn1", "pressed", false);
  const after = run(simulation, 0.5);
  assert.ok(after.modules.d1.current > 0.001 && !after.modules.c1.broken);
  assert.ok(run(simulation, 8).modules.d1.current < 0.0002);
});

test("an electrolytic capacitor the wrong way round breaks", () => {
  const simulation = new Simulation({
    modules: [{ id: "psu1", type: "supply" }, { id: "c1", type: "capacitor" }, { id: "r1", type: "resistor" }],
    wires: [["psu1.plus", "r1.a"], ["r1.b", "c1.minus"], ["c1.plus", "psu1.minus"]],
  });
  assert.equal(run(simulation, 1).modules.c1.broken, "reverse voltage");
});

test("the waves of the generator", () => {
  assert.equal(wave("square", 1, 2.5, 2.5, 0.25), 5);
  assert.equal(wave("square", 1, 2.5, 2.5, 0.75), 0);
  near(wave("sine", 2, 3, 0, 0.125), 3, 1e-9);
  near(wave("triangle", 1, 1, 0, 0), 0, 1e-9);
  near(wave("triangle", 1, 1, 0, 0.25), 1, 1e-9);
  near(wave("triangle", 1, 1, 0, 0.75), -1, 1e-9);
});

test("the generator blinks the LED", () => {
  const simulation = sample("blink");
  assert.ok(run(simulation, 0.25).modules.d1.current > 0.005);
  near(run(simulation, 0.5).modules.d1.current, 0, 1e-6);
});

test("the scope shows a full screen that starts at a rising edge", () => {
  const [input, output] = run(sample("lowpass"), 0.1, 1e-5).modules.osc1.trace!;
  assert.equal(input.length, POINTS);
  assert.ok(input[0] > 2.5);
  assert.ok(Math.min(...input) < 0.1 && Math.max(...input) > 4.5);
  // 1 kΩ and 1 µF round the edges but reach the ends within half a period of 5 ms
  assert.ok(Math.max(...output) > 4.5 && output[0] < 1);
});

test("in slow motion less time passes, in finer steps", () => {
  const host = createHost();
  const board = SAMPLES.find((s) => s.id === "blink")!.board;
  host({ type: "load", circuit: circuitOf(board) });
  const at = (speed: number) => {
    const response = host({ type: "tick", milliseconds: 50, speed });
    assert.equal(response.type, "state");
    return response.type === "state" ? response.state.time : 0;
  };
  near(at(1), 0.05, STEP / 1000 + 1e-9);
  near(at(0.001), 0.05005, 1e-6);
});

test("the new parts are kept in a file", () => {
  for (const id of ["charge", "afterglow", "blink", "lowpass"]) {
    const { board, name } = SAMPLES.find((s) => s.id === id)!;
    const { file, errors, notes } = check(stringify(board, name));
    assert.deepEqual([errors, notes], [[], []], id);
    assert.equal(stringify(file!.board, name), stringify(board, name));
  }
});

test("a megahertz signal is followed in fine steps, and time slows down for it", () => {
  const host = createHost();
  const board = SAMPLES.find((s) => s.id === "lowpass")!.board;
  const fast = { ...board, modules: board.modules.map((m) =>
    m.id === "gen1" ? { ...m, settings: { ...m.settings, hz: 1e6 } } : m.id === "osc1" ? { ...m, settings: { ...m.settings, timebase: 2e-7 } } : m) };
  host({ type: "load", circuit: circuitOf(fast) });
  const response = host({ type: "tick", milliseconds: 50 });
  assert.equal(response.type, "state");
  if (response.type !== "state") return;
  near(response.state.time, MAX_STEPS / (1e6 * 40), 1e-9);
  near(response.state.rate!, response.state.time / 0.05, 1e-9);
  const [input] = response.state.modules.osc1.trace!;
  assert.ok(Math.min(...input) < 0.5 && Math.max(...input) > 4.5);
});

test("a kilohertz generator still runs in real time", () => {
  const host = createHost();
  host({ type: "load", circuit: { modules: [{ id: "gen1", type: "generator", settings: { hz: 1000 } }], wires: [] } });
  const response = host({ type: "tick", milliseconds: 50 });
  assert.ok(response.type === "state" && response.state.rate === 1);
  near(response.type === "state" ? response.state.time : 0, 0.05, 1e-4);
});
