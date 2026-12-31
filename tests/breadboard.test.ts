import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY, addModule, breadboardOf, circuitOf, isFree, moveModule, plugs, removeModule, rotateModule, type Board, type BoardModule,
} from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { CATALOG } from "../src/core/catalog.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

const sample = () => SAMPLES.find((s) => s.id === "first")!.board;
const get = (board: Board, id: string) => board.modules.find((m) => m.id === id)!;
const run = (board: Board) => new Simulation(circuitOf(board)).state();

test("legs in holes are connected, the LED glows", () => {
  const board = sample();
  assert.deepEqual(plugs(board), [["r1.a", "bb1.c5"], ["r1.b", "bb1.c9"], ["d1.anode", "bb1.d9"], ["d1.cathode", "bb1.d11"]]);
  assert.ok(run(board).modules.d1.current > 0.018);
});

test("a part moved to other columns is not connected any more", () => {
  const moved = moveModule(sample(), "d1", 25, 7);
  assert.notEqual(moved, sample());
  assert.ok(Math.abs(run(moved).modules.d1.current) < 1e-6);
});

test("the breadboard takes its parts along, the wires still fit", () => {
  const moved = moveModule(sample(), "bb1", 15, 5);
  assert.deepEqual([get(moved, "r1").x, get(moved, "r1").y], [20, 10]);
  assert.ok(run(moved).modules.d1.current > 0.018);
  assert.equal(moveModule(sample(), "bb1", 3, 1).modules[1].x, 12); // the supply is in the way
});

test("parts may lie in neighbouring rows but not cross or share a hole", () => {
  const board = sample();
  const at = (x: number, y: number, rotation: 0 | 1 = 0): BoardModule => ({ ...get(board, "d1"), id: "d2", x, y, rotation });
  assert.ok(isFree(board, at(18, 4))); // one row above r1
  assert.ok(!isFree(board, at(18, 6))); // on r1
  assert.ok(!isFree(board, at(18, 5, 1))); // across r1
  assert.ok(!isFree(board, at(43, 7))); // one leg beside the board
});

test("a part has to fit completely or stay away from the breadboard", () => {
  const board = addModule(EMPTY, "breadboard", 0, 0).board;
  const supply = addModule(board, "supply", 5, 5).board;
  assert.ok(isFree(supply, get(supply, "psu1")));
  assert.equal(plugs(supply).length, 0);
});

test("removing and turning", () => {
  const board = sample();
  assert.equal(rotateModule(board, "bb1"), board);
  const without = removeModule(board, "bb1");
  assert.equal(without.wires.length, 0);
  assert.equal(plugs(without).length, 0);
});

test("a file keeps plugged parts in place, whatever the order", () => {
  const board = sample();
  const reversed = { ...board, modules: [...board.modules].reverse() };
  const { file, notes } = check(stringify(reversed, "x"));
  assert.deepEqual(notes, []);
  assert.deepEqual(file!.board, reversed);
  assert.equal(CATALOG.breadboard.pins.length, 420);
});

test("every part of every sample is plugged in", () => {
  for (const { id, board } of SAMPLES) {
    for (const part of board.modules.filter((m) => CATALOG[m.type].pluggable)) {
      assert.ok(breadboardOf(board, part), `${id}: ${part.id}`);
    }
  }
});
