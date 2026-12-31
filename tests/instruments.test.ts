import assert from "node:assert/strict";
import { test } from "node:test";
import { addModule, circuitOf, connect, findPin, rotateModule, setSetting, EMPTY, type Board } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { meterValue } from "../src/core/catalog.ts";
import type { Circuit } from "../src/core/netlist.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

function run(circuit: Circuit, seconds = 2) {
  const simulation = new Simulation(circuit);
  for (let i = 0; i < seconds * 1000; i++) simulation.step(0.001);
  return simulation.state();
}
const sample = (id: string) => circuitOf(SAMPLES.find((s) => s.id === id)!.board);
const near = (value: number, wanted: number, by = 0.01) => assert.ok(Math.abs(value - wanted) <= Math.abs(wanted) * by, `${value} is not ${wanted}`);

const supply = (id: string, settings = {}) => ({ id, type: "supply", settings });

test("a supply at its limit holds the current", () => {
  for (const ohms of [1, 47, 330]) {
    const state = run({
      modules: [supply("psu1", { limit: 0.01 }), { id: "r1", type: "resistor", settings: { ohms } }],
      wires: [["psu1.plus", "r1.a"], ["r1.b", "psu1.minus"]],
    });
    near(state.modules.psu1.current, 0.01);
    assert.ok(state.converged && state.modules.psu1.limited);
  }
});

test("an LED without a resistor survives on a low limit", () => {
  const state = run(sample("limit"));
  near(state.modules.d1.current, 0.015);
  assert.equal(state.modules.d1.broken, undefined);
  assert.deepEqual(state.warnings, ["psu1 limits the current"]);
  assert.ok(state.converged);
});

test("below the limit the supply holds its voltage", () => {
  const state = run(sample("first"));
  assert.ok(!state.modules.psu1.limited);
  near(state.modules.psu1.volts[0] - state.modules.psu1.volts[1], 9);
});

test("two supplies in series obey the smaller limit", () => {
  const state = run({
    modules: [supply("psu1", { limit: 0.02 }), supply("psu2", { limit: 0.5 }), { id: "r1", type: "resistor", settings: { ohms: 100 } }],
    wires: [["psu1.minus", "psu2.plus"], ["psu1.plus", "r1.a"], ["r1.b", "psu2.minus"]],
  });
  near(state.modules.r1.current, 0.02);
  assert.ok(state.converged && state.modules.psu1.limited && !state.modules.psu2.limited);
});

test("the meters show voltage and current", () => {
  const state = run(sample("measure"));
  near(state.modules.dmm2.current, state.modules.r1.current);
  near(state.modules.dmm1.volts[0] - state.modules.dmm1.volts[1], 330 * state.modules.r1.current);
});

test("the meter measures a resistance and says when there is none", () => {
  const measure = (ohms?: number) => {
    const state = run({
      modules: [{ id: "dmm1", type: "meter", settings: { mode: "ohms" } }, { id: "r1", type: "resistor", settings: { ohms: ohms ?? 1 } }],
      wires: ohms === undefined ? [] : [["dmm1.v", "r1.a"], ["r1.b", "dmm1.com"]],
    });
    const m = state.modules.dmm1;
    return meterValue("ohms", m.volts[0] - m.volts[1], m.current);
  };
  for (const ohms of [10, 4700, 1e6]) near(measure(ohms), ohms);
  assert.equal(measure(), Infinity);
});

test("the fuse of the meter blows if it shorts the supply in amps", () => {
  const state = run({
    modules: [supply("psu1"), { id: "dmm1", type: "meter", settings: { mode: "amps" } }],
    wires: [["psu1.plus", "dmm1.v"], ["dmm1.com", "psu1.minus"]],
  });
  assert.equal(state.modules.dmm1.broken, "current");
});

test("a shorted battery breaks, one with a load does not", () => {
  const state = run({ modules: [{ id: "bat1", type: "battery" }], wires: [["bat1.plus", "bat1.minus"]] });
  assert.equal(state.modules.bat1.broken, "current");
  assert.equal(run(sample("battery")).modules.bat1.broken, undefined);
});

test("instruments are saved, wired in their colours and not turned", () => {
  let board: Board = EMPTY;
  for (const [type, x] of [["battery", 0], ["meter", 10]] as const) board = addModule(board, type, x, 0).board;
  board = connect(connect(board, "bat1.plus", "dmm1.v"), "bat1.minus", "dmm1.com");
  assert.deepEqual(board.wires.map((w) => w.color), [0, 6]);
  assert.deepEqual(check(stringify(board, "x")).file!.board, board);
  assert.equal(rotateModule(board, "dmm1"), board);
});

test("the samples with a meter show what their hints say", () => {
  const reading = (id: string, mode: string) => {
    const state = run(sample(id));
    const meter = state.modules.dmm1;
    assert.deepEqual(state.warnings, []);
    return meterValue(mode, meter.volts[0] - meter.volts[1], meter.current);
  };
  near(reading("divider", "volts"), 9 * 1000 / 3200);
  near(reading("ohms", "ohms"), 5000);
});

test("swapped sockets trade places, the circuit stays the same", () => {
  const board = SAMPLES.find((s) => s.id === "divider")!.board;
  const swapped = setSetting(board, "dmm1", "swapped", true);
  assert.deepEqual(findPin(swapped, "dmm1.v"), findPin(board, "dmm1.com"));
  assert.deepEqual(findPin(swapped, "dmm1.com"), findPin(board, "dmm1.v"));
  assert.deepEqual(run(circuitOf(swapped)).modules.dmm1, run(circuitOf(board)).modules.dmm1);
  assert.deepEqual(check(stringify(swapped, "x")).file!.board, swapped);
});

test("the sockets of a supply can move to its left side", () => {
  const board = SAMPLES.find((s) => s.id === "first")!.board;
  const left = setSetting(board, "psu1", "left", true);
  for (const pin of ["psu1.plus", "psu1.minus"]) {
    assert.equal(findPin(left, pin).x, findPin(board, pin).x - 6);
    assert.equal(findPin(left, pin).y, findPin(board, pin).y);
  }
  assert.deepEqual(check(stringify(left, "x")).file!.board, left);
});

test("the measured series and parallel circuits obey the rules of their hints", () => {
  const read = (id: string) => {
    const state = run(sample(id));
    assert.deepEqual(state.warnings, []);
    return ["dmm1", "dmm2", "dmm3", "dmm4"].map((meter) => {
      const { volts, current } = state.modules[meter];
      const amps = SAMPLES.find((s) => s.id === id)!.board.modules.find((m) => m.id === meter)!.settings.mode === "amps";
      return amps ? current : volts[0] - volts[1];
    });
  };
  const [i, u1, u2, u] = read("series-measured");
  near(i, 9 / 3200);
  near(u1, 1000 * i);
  near(u2, 2200 * i);
  near(u, u1 + u2);
  const [total, i1, i2, across] = read("parallel-measured");
  near(i1, across / 1000);
  near(i2, across / 2200);
  near(total, i1 + i2);
});

test("the ohmmeter samples show each resistor and both together", () => {
  for (const [id, total] of [["series-ohms", 3200], ["parallel-ohms", 1 / (1 / 1000 + 1 / 2200)]] as const) {
    const state = run(sample(id));
    assert.deepEqual(state.warnings, []);
    const ohms = ["dmm1", "dmm2", "dmm3"].map((meter) => {
      const { volts, current } = state.modules[meter];
      return (volts[0] - volts[1]) / -current;
    });
    [1000, 2200, total].forEach((expected, i) => assert.ok(Math.abs(Math.abs(ohms[i]) - expected) < 1, `${id}: ${ohms[i]} instead of ${expected}`));
  }
});
