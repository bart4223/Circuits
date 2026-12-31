import assert from "node:assert/strict";
import { test } from "node:test";
import { bendWire, firstBoard, moveWire, sizeWire, styleAll } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";

test("an end of a wire moves to another pin and keeps its colour", () => {
  const board = firstBoard();
  const moved = moveWire(board, 0, "to", "r1.b");
  assert.deepEqual(moved.wires[0], { ...board.wires[0], to: "r1.b" });
  assert.equal(moved.wires.length, board.wires.length);
});

test("an end stays where it is if nothing new would be connected", () => {
  const board = firstBoard();
  assert.equal(moveWire(board, 0, "to", board.wires[0].from), board);
  assert.equal(moveWire(board, 0, "to", board.wires[0].to), board);
});

test("the shape of a wire is kept in a file and can be taken back", () => {
  const board = bendWire(firstBoard(), 0, [0, 0]);
  assert.deepEqual(check(stringify(board, "x")).file!.board, board);
  assert.deepEqual(bendWire(board, 0), firstBoard());
  assert.ok(styleAll(bendWire(firstBoard(), 0, [1, -2]), 0).wires.every((w) => w.bend![1] === -2));
});

test("a bend that is not two numbers is refused", () => {
  const text = stringify(bendWire(firstBoard(), 0, [1, 2]), "x").replace("[1, 2]]", '"up"]');
  assert.match(check(text).errors[0], /two numbers/);
});

test("thickness is kept with and without a bend, and only if it is unusual", () => {
  const thick = sizeWire(firstBoard(), 0, 9);
  for (const board of [thick, bendWire(thick, 0, [0, 0])]) assert.deepEqual(check(stringify(board, "x")).file!.board, board);
  assert.deepEqual(sizeWire(thick, 0, 5), firstBoard());
  assert.ok(styleAll(thick, 0).wires.every((w) => w.width === 9));
  assert.match(check(stringify(sizeWire(firstBoard(), 0, 40), "x")).errors[0], /from 3 to 12/);
});
