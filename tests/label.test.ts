import assert from "node:assert/strict";
import { test } from "node:test";
import { firstBoard, setLabel } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";

test("a name is kept in a file and can be taken away", () => {
  const board = setLabel(firstBoard(), "r1", "  Series resistor ");
  assert.equal(board.modules.find((m) => m.id === "r1")!.label, "Series resistor");
  assert.deepEqual(check(stringify(board, "x")).file!.board, board);
  assert.deepEqual(setLabel(board, "r1", " "), firstBoard());
});

test("too long a name is refused", () => {
  const text = stringify(setLabel(firstBoard(), "r1", "a"), "x").replace('"label": "a"', `"label": "${"a".repeat(25)}"`);
  assert.match(check(text).errors[0], /at most 24 characters/);
});
