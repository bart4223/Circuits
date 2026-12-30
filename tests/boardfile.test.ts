import assert from "node:assert/strict";
import { test } from "node:test";
import { circuitOf, firstBoard, isFree, rotateModule } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

test("a written board is read back unchanged", () => {
  const board = rotateModule(firstBoard(), "r1");
  const { file, errors, notes } = check(stringify(board, "Mine"));
  assert.deepEqual([errors, notes], [[], []]);
  assert.equal(file!.name, "Mine");
  assert.deepEqual(file!.board, board);
});

test("every sample is valid, has no overlaps and runs", () => {
  for (const { id, board } of SAMPLES) {
    assert.ok(board.modules.every((m) => isFree(board, m)), `${id} overlaps`);
    assert.deepEqual(check(stringify(board, id)).file!.board, board, id);
    assert.ok(new Simulation(circuitOf(board)).state().converged, id);
  }
});

test("the samples do what their hints say", () => {
  const state = (id: string) => new Simulation(circuitOf(SAMPLES.find((s) => s.id === id)!.board)).state();
  for (const id of ["series", "parallel", "stacked"]) {
    const d1 = state(id).modules.d1.current;
    assert.ok(d1 > 0.01 && d1 < 0.03, `${id}: ${d1}`);
    assert.deepEqual(state(id).warnings, [], id);
  }
  const { r1, r2 } = state("divider").modules;
  assert.ok(Math.abs(r1.volts[0] - r1.volts[1] - 6.19) < 0.01);
  assert.ok(Math.abs(r2.volts[0] - 2.81) < 0.01);
});

test("mistakes are named", () => {
  const errors = (modules: unknown, wires: unknown = []) => check(JSON.stringify({ circuits: 1, modules, wires })).errors.join(" ");
  const r1 = { id: "r1", type: "resistor", at: [0, 0] };
  assert.match(check("{").errors[0], /Not valid JSON/);
  assert.match(errors([{ ...r1, type: "valve" }]), /"type" must be one of/);
  assert.match(errors([{ ...r1, type: "toString" }]), /"type" must be one of/);
  assert.match(errors([r1, r1]), /used twice/);
  assert.match(errors([{ ...r1, at: [1.5, 0] }]), /two whole numbers/);
  assert.match(errors([{ ...r1, settings: { ohms: -1 } }]), /from 1 to 10000000/);
  assert.match(errors([r1], [["r1.a", "r9.b"]]), /no pin "r9.b"/);
  assert.match(errors([r1], [["r1.a", "r1.b", "pink"]]), /colour must be one of/);
});

test("notes: overlaps are moved apart, unknown settings ignored", () => {
  const r = (id: string) => ({ id, type: "resistor", at: [0, 0], settings: { colour: "red" } });
  const { file, notes } = check(JSON.stringify({ circuits: 1, modules: [r("r1"), r("r2")] }));
  assert.ok(file!.board.modules.every((m) => isFree(file!.board, m)));
  assert.equal(notes.length, 3);
});
