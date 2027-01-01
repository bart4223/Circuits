import { KNOBS } from "../src/ui/view.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Circuit } from "../src/core/netlist.ts";
import { circuitOf, pinPosition } from "../src/core/board.ts";
import { CATALOG } from "../src/core/catalog.ts";
import { SAMPLES } from "../src/core/samples.ts";
import { Simulation } from "../src/core/simulation.ts";

const speakerAt = (settings: Record<string, number | string | boolean>): Circuit => ({
  modules: [
    { id: "g", type: "generator", settings: { wave: "sine", hz: 440, amplitude: 2, offset: 0, on: true, ...settings } },
    { id: "s", type: "speaker", settings: {} },
  ],
  wires: [["g.out", "s.plus"], ["g.gnd", "s.minus"]],
});
const run = (simulation: Simulation, seconds: number, step = 5e-5) => {
  for (let i = 0; i < seconds / step; i++) simulation.step(step);
  return simulation.state();
};

test("a speaker finds the tone and the shape of its signal", () => {
  const sine = run(new Simulation(speakerAt({})), 0.3).modules.s.sound!;
  assert.ok(Math.abs(sine.hz - 440) < 5, String(sine.hz));
  assert.ok(sine.level > 0);
  const square = run(new Simulation(speakerAt({ wave: "square" })), 0.3).modules.s.sound!;
  const third = (w: number[]) => Math.hypot(w[2], w[14]) / Math.hypot(w[0], w[12]);
  assert.ok(third(sine.wave!) < 0.1, String(third(sine.wave!)));
  assert.ok(third(square.wave!) > 0.2, String(third(square.wave!)));
});

test("a direct voltage is not heard and burns a speaker out", () => {
  const state = run(new Simulation({
    modules: [{ id: "b", type: "battery", settings: { cell: "9V" } }, { id: "s", type: "speaker", settings: {} }],
    wires: [["b.plus", "s.plus"], ["b.minus", "s.minus"]],
  }), 3, 1e-3);
  assert.equal(state.modules.s.broken, "power");
});

/** The LM386 on 9 V with a sine of 20 mV at its input, and what else lies between pins 1 and 8. */
const amplifier = (bridged: boolean): Circuit => ({
  modules: [
    { id: "p", type: "supply", settings: { volts: 9, limit: 1, ohms: 0.5, on: true } },
    { id: "g", type: "generator", settings: { wave: "sine", hz: 100, amplitude: 0.02, offset: 0, on: true } },
    { id: "u", type: "amp", settings: {} },
    { id: "c", type: "capacitor", settings: { farads: 1e-5, rating: 25 } },
    { id: "r", type: "resistor", settings: { ohms: 10000, watts: 0.25 } },
  ],
  wires: [["p.plus", "u.vs"], ["p.minus", "u.gnd"], ["g.gnd", "u.gnd"], ["u.inm", "u.gnd"], ["g.out", "u.inp"],
    ["u.out", "r.a"], ["r.b", "u.gnd"], ...(bridged ? [["c.plus", "u.g1"], ["c.minus", "u.g8"]] as [string, string][] : [])],
});
const swing = (circuit: Circuit) => {
  const simulation = new Simulation(circuit);
  const seen: number[] = [];
  for (let i = 0; i < 4000; i++) {
    simulation.step(1e-4);
    if (i > 3000) seen.push(simulation.state().modules.u.volts[4] - simulation.state().modules.u.volts[3]);
  }
  return (Math.max(...seen) - Math.min(...seen)) / 2;
};

test("the LM386 amplifies 20 times, 200 times with a capacitor from pin 1 to pin 8", () => {
  const plain = swing(amplifier(false));
  assert.ok(Math.abs(plain - 0.4) < 0.03, String(plain));
  const bridged = swing(amplifier(true));
  assert.ok(bridged > 2.5, String(bridged));
});

test("the loudspeaker sample plays 440 Hz and hurts nothing", () => {
  const sample = SAMPLES.find((s) => s.id === "speaker")!;
  const state = run(new Simulation(circuitOf(sample.board)), 0.5, 1e-4);
  assert.deepEqual(state.warnings.filter((w) => /overloaded|burnt|Short/.test(w)), []);
  const sound = state.modules.sp1.sound!;
  assert.ok(Math.abs(sound.hz - 440) < 10, String(sound.hz));
  assert.ok(sound.level > 0.3, String(sound.level));
});

test("the loudspeaker sample stands full volume with the gain of 200", () => {
  const circuit = circuitOf(SAMPLES.find((s) => s.id === "speaker")!.board);
  const loud: Circuit = {
    modules: [...circuit.modules.map((m) => (m.id === "p1" ? { ...m, settings: { ...m.settings, position: 100 } } : m)),
      { id: "c9", type: "capacitor", settings: { farads: 1e-5, rating: 25 } }],
    wires: [...circuit.wires, ["c9.plus", "u1.g1"], ["c9.minus", "u1.g8"]],
  };
  const state = run(new Simulation(loud), 3, 1e-4);
  assert.deepEqual(state.warnings.filter((w) => /overloaded|burnt|Short/.test(w)), []);
});

test("the sockets of a scope can trade places", () => {
  const scope = (settings: Record<string, boolean>) => ({ id: "o", type: "scope", x: 0, y: 0, rotation: 0 as const, settings: { ...CATALOG.scope.settings, ...settings } });
  const order = (settings: Record<string, boolean>) =>
    ["ch1", "ch2", "gnd"].sort((a, b) => pinPosition(scope(settings), a).x - pinPosition(scope(settings), b).x).join(" ");
  assert.equal(order({}), "ch1 ch2 gnd");
  assert.equal(order({ swapped: true }), "ch2 ch1 gnd");
  assert.equal(order({ left: true }), "gnd ch1 ch2");
  assert.equal(order({ swapped: true, left: true }), "gnd ch2 ch1");
});

test("the scope can be coloured and is bare metal unless said otherwise", () => {
  assert.equal(CATALOG.scope.settings.paint, "grey");
});

test("supply and battery can be coloured, grey is how they were", () => {
  assert.equal(CATALOG.supply.settings.paint, "grey");
  assert.equal(CATALOG.battery.settings.paint, "grey");
});

test("the breadboard can be coloured too", () => {
  assert.equal(CATALOG.breadboard.settings.paint, "grey");
});

test("each channel of the scope has a colour to choose", () => {
  assert.equal(CATALOG.scope.settings.trace1, "yellow");
  assert.equal(CATALOG.scope.settings.trace2, "cyan");
});

test("generator and potentiometer can be coloured", () => {
  assert.equal(CATALOG.generator.settings.paint, "grey");
  assert.equal(CATALOG.pot.settings.paint, "blue");
});

test("the scale knobs of the scope step through the volts per division, larger curve to the right", () => {
  assert.equal(KNOBS.vdiv1.fromTurn(0), 10);
  assert.equal(KNOBS.vdiv1.fromTurn(1), 0.5);
  assert.equal(KNOBS.vdiv2.fromTurn(KNOBS.vdiv2.toTurn(2)), 2);
});

test("the multimeter can be coloured too", () => {
  assert.equal(CATALOG.meter.settings.paint, "grey");
});

test("ICs can be painted, the display keeps its own colour of light", () => {
  for (const type of ["timer", "gate", "inverter", "opamp", "amp", "ring", "counter"]) assert.equal(CATALOG[type].settings.paint, "grey", type);
  assert.equal(CATALOG.gate.settings.kind, "00");
  assert.equal(CATALOG.display.settings.paint, undefined);
});
