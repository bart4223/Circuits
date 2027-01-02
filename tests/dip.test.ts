import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { check, stringify } from "../src/core/boardfile.ts";
import { CATALOG } from "../src/core/catalog.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { schematic } from "../src/core/schematic.ts";
import { Simulation } from "../src/core/simulation.ts";

const { board, name } = SAMPLES.find((s) => s.id === "dip")!;
const withContacts = (on: boolean[]) => ({
  ...board,
  modules: board.modules.map((m) => (m.id === "dip1" ? { ...m, settings: { ...m.settings, ...Object.fromEntries(on.map((v, i) => [`s${i + 1}`, v])) } } : m)),
});
const lit = (on: boolean[]) => {
  const simulation = new Simulation(circuitOf(withContacts(on)));
  for (let i = 0; i < 200; i++) simulation.step(1e-4);
  const state = simulation.state();
  assert.deepEqual(Object.entries(state.modules).filter(([, m]) => m.broken), []);
  return [1, 2, 3, 4].map((n) => Math.abs(state.modules[`d${n}`].current) > 0.002);
};

test("every contact lights its own LED and no other", () => {
  assert.deepEqual(lit([false, false, false, false]), [false, false, false, false]);
  for (let n = 0; n < 4; n++) {
    const only = [0, 1, 2, 3].map((i) => i === n);
    assert.deepEqual(lit(only), only);
  }
  assert.deepEqual(lit([true, true, true, true]), [true, true, true, true]);
});

test("the positions are kept in a file", () => {
  const { file, errors, notes } = check(stringify(board, name));
  assert.deepEqual([errors, notes], [[], []]);
  const dip = file!.board.modules.find((m) => m.id === "dip1")!;
  assert.deepEqual([1, 2, 3, 4].map((n) => dip.settings[`s${n}`]), [true, false, true, false]);
});

test("the schematic shows one switch for every wired contact", () => {
  const drawn = schematic(circuitOf(board)).symbols.filter((s) => s.id === "dip1");
  assert.deepEqual(drawn.map((s) => s.position).sort(), [1, 2, 3, 4]);
});

test("there are packages with 4 and with 8 contacts", () => {
  for (const n of [4, 8]) {
    const type = CATALOG[`dip${n}`];
    assert.equal(type.pins.length, 2 * n);
    assert.equal(type.elements(type.pins.map((_, i) => i), type.settings).length, n);
  }
});
