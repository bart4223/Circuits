import { test } from "node:test";
import assert from "node:assert/strict";
import { circuitOf } from "../src/core/board.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { schematic } from "../src/core/schematic.ts";

const of = (id: string) => schematic(circuitOf(SAMPLES.find((s) => s.id === id)!.board));

test("every sample has a schematic with all its parts inside it", () => {
  for (const sample of SAMPLES) {
    const { symbols, blocks, tags, width, height } = schematic(circuitOf(sample.board));
    const shown = new Set([...symbols, ...blocks, ...tags].map((s) => s.id));
    for (const b of blocks) assert.ok(b.x >= 0 && b.x + b.width < width && b.y > 0 && b.y < height, `${sample.id}: ${b.id} is outside`);
    for (const module of sample.board.modules) assert.ok(module.type === "breadboard" || shown.has(module.id), `${sample.id}: ${module.id}`);
    for (const s of symbols) assert.ok(s.x > 0 && s.x < width && s.y > 0 && s.y < height, `${sample.id}: ${s.id} is outside`);
    assert.equal(new Set(symbols.map((s) => s.x)).size, symbols.length, `${sample.id}: two parts in one column`);
  }
});

test("a series circuit reads from plus at the top to 0 V at the bottom", () => {
  const circuit = {
    modules: [{ id: "psu1", type: "supply" }, { id: "r1", type: "resistor" }, { id: "d1", type: "led" }],
    wires: [["psu1.plus", "r1.a"], ["r1.b", "d1.anode"], ["d1.cathode", "psu1.minus"]] as [string, string][],
  };
  const { symbols } = schematic(circuit);
  const [supply, resistor, led] = ["psu1", "r1", "d1"].map((id) => symbols.find((s) => s.id === id)!);
  assert.ok(resistor.y < led.y && resistor.x < led.x && supply.x < resistor.x);
  assert.ok(!supply.flipped && !resistor.flipped && !led.flipped);
  // turned round it is drawn the other way up
  const reversed = schematic({ ...circuit, wires: [["psu1.plus", "r1.a"], ["r1.b", "d1.cathode"], ["d1.anode", "psu1.minus"]] });
  assert.ok(reversed.symbols.find((s) => s.id === "d1")!.flipped);
});

test("an empty board has an empty schematic", () => {
  assert.deepEqual(schematic({ modules: [], wires: [] }).symbols, []);
});
