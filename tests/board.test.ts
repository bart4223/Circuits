import { resizeModule } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY, addModule, circuitOf, connect, firstBoard, isFree, moveModule, pinPosition, removeModule, rotateModule, sizeOf,
  type Board,
} from "../src/core/board.ts";
import { History } from "../src/core/history.ts";
import { Simulation } from "../src/core/simulation.ts";

const allFree = (board: Board) => board.modules.every((m) => isFree(board, m));

test("the first board is free of overlaps and its LED glows", () => {
  const board = firstBoard();
  assert.ok(allFree(board));
  const state = new Simulation(circuitOf(board)).state();
  assert.ok(state.modules.d1.current > 0.02);
  assert.deepEqual(state.warnings, []);
});

test("new modules get their own id and a free place", () => {
  let board = EMPTY;
  for (let i = 0; i < 6; i++) board = addModule(board, "resistor", 5, 5).board;
  assert.deepEqual(board.modules.map((m) => m.id), ["r1", "r2", "r3", "r4", "r5", "r6"]);
  assert.ok(allFree(board));
});

test("a module cannot be moved onto another", () => {
  const board = firstBoard();
  assert.equal(moveModule(board, "d1", 12, 4), board);
  assert.equal(moveModule(board, "d1", 30, 9).modules.find((m) => m.id === "d1")!.x, 30);
});

test("four quarter turns bring the pins back", () => {
  let board = addModule(EMPTY, "resistor", 4, 4).board;
  const pins = () => ["a", "b"].map((name) => pinPosition(board.modules[0], name));
  const before = pins();
  board = rotateModule(board, "r1");
  assert.deepEqual(sizeOf(board.modules[0]), { width: 2, height: 4 });
  const [a, b] = pins();
  assert.equal(a.x, b.x);
  assert.equal(b.y - a.y, 4);
  for (let i = 0; i < 3; i++) board = rotateModule(board, "r1");
  assert.deepEqual(pins(), before);
});

test("wires: no doubles, gone with their module", () => {
  const board = firstBoard();
  assert.equal(connect(board, "r1.a", "psu1.plus"), board);
  assert.equal(connect(board, "r1.a", "r1.a"), board);
  assert.throws(() => connect(board, "r1.a", "x1.a"), /unknown module/);
  assert.equal(removeModule(board, "d1").wires.length, 2);
});

test("undo and redo", () => {
  const history = new History({ n: 0 });
  history.push({ n: 1 });
  history.push({ n: 1 });
  history.push({ n: 2 });
  assert.deepEqual(history.undo(), { n: 1 });
  assert.deepEqual(history.undo(), { n: 0 });
  assert.equal(history.undo(), undefined);
  assert.deepEqual(history.redo(), { n: 1 });
  history.push({ n: 5 });
  assert.equal(history.canRedo, false);
});

test("an instrument can be resized, and its pins and its place go along", () => {
  const start = addModule(EMPTY, "scope", 0, 0).board;
  const large = resizeModule(start, "osc1", 1.5);
  assert.deepEqual(sizeOf(large.modules[0]), { width: 18, height: 18 });
  assert.deepEqual(pinPosition(large.modules[0], "ch1"), { x: 3, y: 18 });
  const { file, errors } = check(stringify(large, "Large"));
  assert.deepEqual(errors, []);
  assert.equal(file!.board.modules[0].settings.size, 1.5);
  // a neighbour below: it grows upwards instead
  const crowded = addModule(start, "supply", 0, 13).board;
  const grown = resizeModule(crowded, "osc1", 1.5).modules[0];
  assert.deepEqual([grown.x, grown.y], [0, -6]);
  // parts have no size
  const part = addModule(EMPTY, "resistor", 0, 0).board;
  assert.deepEqual(resizeModule(part, "r1", 2), part);
});
