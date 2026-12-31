import assert from "node:assert/strict";
import { test } from "node:test";
import { circuitOf, firstBoard, setSetting } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { FORWARD_VOLTS, LED_COLORS } from "../src/core/led.ts";
import { Simulation } from "../src/core/simulation.ts";

const forward = (s: Simulation) => s.state().modules.d1.volts[0] - s.state().modules.d1.volts[1];

test("every colour takes its own voltage, also when changed while running", () => {
  const running = new Simulation(circuitOf(firstBoard()));
  for (const color of LED_COLORS) {
    running.set("d1", "color", color);
    assert.ok(running.state().converged, color);
    assert.ok(Math.abs(forward(running) - FORWARD_VOLTS[color]) < 0.05, `${color}: ${forward(running)}`);
    assert.ok(Math.abs(forward(new Simulation(circuitOf(setSetting(firstBoard(), "d1", "color", color)))) - forward(running)) < 1e-4);
  }
});

test("the colour is kept in a file, unknown colours are named", () => {
  const board = setSetting(firstBoard(), "d1", "color", "blue");
  assert.deepEqual(check(stringify(board, "x")).file!.board, board);
  assert.match(check(stringify(board, "x").replace('"blue" }', '"pink" }')).errors[0], /"color" must be one of/);
});
