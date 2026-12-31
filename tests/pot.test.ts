import assert from "node:assert/strict";
import { test } from "node:test";
import { circuitOf, plugs, setSetting, type Board } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

const dimmer = SAMPLES.find((s) => s.id === "dimmer")!.board;

function run(board: Board) {
  const simulation = new Simulation(circuitOf(board));
  for (let i = 0; i < 3000; i++) simulation.step(0.001);
  return simulation.state().modules;
}

test("the dimmer sample is plugged in and survives both ends", () => {
  assert.equal(plugs(dimmer).filter(([pin]) => pin.startsWith("p1.")).length, 3);
  assert.deepEqual(plugs(dimmer).find(([pin]) => pin === "p1.wiper"), ["p1.wiper", "bb1.c11"]);
  assert.deepEqual(check(stringify(dimmer, "x")).file!.board, dimmer);
  const low = run(setSetting(dimmer, "p1", "position", 0));
  const high = run(setSetting(dimmer, "p1", "position", 100));
  assert.ok(low.d1.current > 2.5 * high.d1.current);
  assert.ok(high.d1.current > 0.003);
  for (const state of [low, high]) assert.equal(state.p1.broken, undefined);
});

test("too much current through a short piece of the track burns it", () => {
  const board = setSetting(setSetting(dimmer, "p1", "ohms", 10000), "r1", "ohms", 330);
  assert.equal(run(setSetting(board, "p1", "position", 2)).p1.broken, "power");
});
