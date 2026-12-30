import { colorRings, e12 } from "../core/colorcode.ts";
import { RED_LED } from "../core/led.ts";
import { startEngine } from "./engine.ts";

const SUPPLY = 9;
const values = e12(47, 10000);
const $ = (id: string) => document.getElementById(id)!;
const slider = $("ohms") as HTMLInputElement;
const power = $("power") as HTMLInputElement;
const speed = $("speed") as HTMLButtonElement;

const amps = (value: number) => `${(value * 1000).toFixed(value < 0.001 ? 3 : 2)} mA`;
const ohms = (value: number) => (value >= 1000 ? `${value / 1000} kΩ` : `${value} Ω`);

const started = startEngine();

let latest = 0;
async function update() {
  const value = values[Number(slider.value)];
  const volts = power.checked ? SUPPLY : 0;
  const ticket = ++latest;
  $("value").textContent = ohms(value);
  colorRings(value).forEach((color, i) => $(`ring${i}`).setAttribute("class", `ring ${color}`));
  const engine = await started;
  const result = await engine.ask({ type: "light", volts, ohms: value });
  if (ticket !== latest || result.type !== "light") return;

  const current = Math.max(0, result.current);
  // brightness grows quickly at small currents, as the eye sees it
  const glow = Math.min(1, Math.sqrt(current / RED_LED.maxCurrent));
  $("glow").style.opacity = String(glow);
  $("lens").style.fillOpacity = String(0.35 + 0.65 * glow);
  $("supply").textContent = power.checked ? `${SUPPLY} V` : "off";
  $("current").textContent = amps(current);
  $("vr").textContent = `${(volts - result.ledVolts).toFixed(3)} V`;
  $("vled").textContent = `${result.ledVolts.toFixed(3)} V`;
  $("reference").textContent = amps(result.reference);
  const deviation = Math.abs(result.current - result.reference);
  $("check").textContent = result.converged && deviation < 1e-6
    ? `matches, ${result.iterations} iterations`
    : `differs by ${deviation.toExponential(1)} A`;
  $("warning").hidden = current <= RED_LED.maxCurrent;
}

speed.addEventListener("click", async () => {
  speed.disabled = true;
  $("result").textContent = "Measuring …";
  // let the text appear even when there is no worker
  await new Promise((done) => setTimeout(done, 50));
  const engine = await started;
  const result = await engine.ask({ type: "speed", side: 10, milliseconds: 2000 });
  speed.disabled = false;
  if (result.type !== "speed") return;
  const perSecond = Math.round(result.perSecond);
  $("result").textContent =
    `${result.nets} nets: ${perSecond.toLocaleString("en")} time steps per second, ` +
    `${result.iterations.toFixed(1)} iterations per step${result.converged ? "" : ", not always converged"}. ` +
    `With steps of 0.1 ms that is ${(perSecond * 1e-4).toFixed(1)} times real time.`;
});

slider.max = String(values.length - 1);
slider.value = String(values.indexOf(330));
slider.addEventListener("input", update);
power.addEventListener("change", update);
started.then((engine) => ($("route").textContent = `Solver runs in: ${engine.route}`));
update();
