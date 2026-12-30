import { firstLight } from "../core/circuits.ts";
import { colorRings, e12 } from "../core/colorcode.ts";
import { RED_LED } from "../core/led.ts";
import type { Request, Response } from "../core/protocol.ts";
import type { State } from "../core/simulation.ts";
import { startEngine } from "./engine.ts";

const TICK = 50;
const values = e12(47, 10000);
const $ = (id: string) => document.getElementById(id)!;
const box = (id: string) => $(id) as HTMLInputElement;
const slider = box("ohms");
const speed = $("speed") as HTMLButtonElement;
const replace = $("replace") as HTMLButtonElement;

const amps = (value: number) => `${(value * 1000).toFixed(Math.abs(value) < 0.001 ? 3 : 2)} mA`;
const volts = (value: number) => `${(Math.abs(value) < 0.0005 ? 0 : value).toFixed(3)} V`;
const percent = (value: number) => `${Math.round(value * 100)} %`;
const ohms = (value: number) => (value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`);
const show = (id: string, visible: boolean) => $(id).toggleAttribute("hidden", !visible);

const started = startEngine();
let speeding = false;

function render(state: State) {
  const { psu1, r1, d1 } = state.modules;
  const current = Math.max(0, d1.current);
  // brightness grows quickly at small currents, as the eye sees it
  const glow = Math.min(1, Math.sqrt(current / RED_LED.maxCurrent));
  $("glow").style.opacity = String(glow);
  $("lens").style.fillOpacity = d1.broken ? "0.15" : String(0.35 + 0.65 * glow);
  show("cross", !!d1.broken);
  $("supply").textContent = box("power").checked ? volts(psu1.volts[0] - psu1.volts[1]).replace(/\.?0+ V$/, " V") : "off";
  $("current").textContent = amps(r1.current);
  $("vr").textContent = volts(r1.volts[0] - r1.volts[1]);
  $("vled").textContent = volts(d1.volts[0] - d1.volts[1]);
  $("heat").textContent = d1.broken ? "burnt out" : percent(d1.heat);
  $("rheat").textContent = r1.broken ? "burnt out" : percent(r1.heat);
  $("time").textContent = `${state.time.toFixed(1)} s`;
  const warnings = state.warnings.join(" · ");
  if ($("warning").textContent !== warnings) $("warning").textContent = warnings;
  replace.hidden = !r1.broken && !d1.broken;
}

async function send(request: Request): Promise<Response> {
  const response = await (await started).ask(request);
  if (response.type === "state") render(response.state);
  return response;
}

function label() {
  const value = values[Number(slider.value)];
  $("value").textContent = ohms(value);
  colorRings(value).forEach((color, i) => $(`ring${i}`).setAttribute("class", `ring ${color}`));
  return value;
}

/** A change of the wiring builds the circuit anew, a change of a value does not. */
function load() {
  show("back", !box("open").checked);
  show("bridge", box("short").checked);
  send({
    type: "load",
    circuit: firstLight({ ohms: label(), on: box("power").checked, open: box("open").checked, short: box("short").checked }),
  });
}

speed.addEventListener("click", async () => {
  speed.disabled = true;
  speeding = true;
  $("result").textContent = "Measuring …";
  // let the text appear even when there is no worker
  await new Promise((done) => setTimeout(done, 50));
  const result = await send({ type: "speed", side: 10, milliseconds: 2000 });
  speed.disabled = false;
  speeding = false;
  if (result.type !== "speed") return;
  const perSecond = Math.round(result.perSecond);
  $("result").textContent =
    `${result.nets} nets: ${perSecond.toLocaleString("en")} time steps per second, ` +
    `${result.iterations.toFixed(1)} iterations per step${result.converged ? "" : ", not always converged"}. ` +
    `With steps of 0.1 ms that is ${(perSecond * 1e-4).toFixed(1)} times real time.`;
});

slider.max = String(values.length - 1);
slider.value = String(values.indexOf(330));
slider.addEventListener("input", () => send({ type: "set", id: "r1", key: "ohms", value: label() }));
box("power").addEventListener("change", () => send({ type: "set", id: "psu1", key: "on", value: box("power").checked }));
box("open").addEventListener("change", load);
box("short").addEventListener("change", load);
replace.addEventListener("click", async () => {
  await send({ type: "replace", id: "r1" });
  await send({ type: "replace", id: "d1" });
});

load();
started.then((engine) => ($("route").textContent = `Solver runs in: ${engine.route}`));

let last = performance.now();
let busy = false;
setInterval(async () => {
  const now = performance.now();
  const milliseconds = now - last;
  if (busy || speeding) return;
  last = now;
  busy = true;
  await send({ type: "tick", milliseconds });
  busy = false;
}, TICK);
