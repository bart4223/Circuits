#!/usr/bin/env python3
"""The wiki pictures: one short GIF per phase, shot from dist/Circuits.html.
images/CircuitsR0.gif is phase 1, R1 is phase 2 and so on. Phase 13, the wiki itself, has none and leaves
no gap: phase 14 is R12;
images/title.png shows the whole app.

    npm run build && npm run gifs            all of them
    python3 tools/make_gifs.py 3 8           only phase 3 and 8 ("title" adds the title picture)
    --light / --classic                      light colours, without "Modern look"

Needs: pip install playwright pillow && playwright install chromium
The circuits run in real time, so two runs give slightly different pictures.
"""
import io
import json
import math
import sys
import time
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
APP = (ROOT / "dist" / "Circuits.html").as_uri()
OUT = ROOT / "images"
SIZE = (640, 480)
VIEW = 920  # width of the window, 4:3; larger than the picture, so that a whole board fits
WIDE = {3: 800, 9: 960, 12: 1100}
COLOURS = 64
# wires, traces and lights are small: without a place of their own their colours get lost in the palette
FIXED = ["#d9342b", "#0a66d0", "#e8b800", "#178a3a", "#f07c00", "#8b4fd0", "#f5f5f5", "#ffd21f", "#45d5ff",
         "#4cd964", "#ff2a1a", "#2f7bff", "#22d94f", "#ffffff"]
LIGHT = "--light" in sys.argv
CLASSIC = "--classic" in sys.argv


class Scene:
    def __init__(self, page):
        self.page = page
        self.frames = []
        self.times = []

    # --- setting up -------------------------------------------------------
    def discard(self):
        if self.page.is_visible("#unsaved"):
            self.page.click('#unsaved button[value="discard"]')
            time.sleep(0.2)

    def sample(self, sample):
        self.page.evaluate(
            """id => { const s = document.getElementById("sample"); s.value = id; s.dispatchEvent(new Event("change")); }""", sample)
        time.sleep(0.2)
        self.discard()
        self.fit()

    def load(self, data):
        with self.page.expect_file_chooser() as chooser:
            self.page.evaluate("document.getElementById('load').click()")
            time.sleep(0.2)
            self.discard()
        if isinstance(data, Path):
            chooser.value.set_files(data)
        else:
            chooser.value.set_files({"name": data["name"] + ".json", "mimeType": "application/json", "buffer": json.dumps(data).encode()})
        time.sleep(0.3)
        self.fit()

    def fit(self):
        self.press("#fit")
        time.sleep(0.5)

    def press(self, selector):
        """A button of the toolbar, which is out of the picture."""
        self.page.evaluate("s => document.querySelector(s).click()", selector)
        time.sleep(0.15)

    def plan(self, shown):
        if self.page.is_checked("#plan") != shown:
            self.press("#plan")

    # --- working on the board ----------------------------------------------
    def middle(self, selector):
        box = self.page.locator(selector).first.bounding_box()
        return box["x"] + box["width"] / 2, box["y"] + box["height"] / 2

    def click(self, selector, **keys):
        x, y = self.middle(selector)
        self.page.mouse.click(x, y, **keys)

    def select(self, module):
        """Clicks a spot of a case on which neither a part nor a wire lies, until the inspector shows it."""
        box = self.page.locator(f'.module[data-id="{module}"] .case').bounding_box()
        for fx, fy in ((0.97, 0.5), (0.5, 0.96), (0.04, 0.96), (0.96, 0.96), (0.5, 0.06), (0.04, 0.5), (0.96, 0.08), (0.7, 0.75)):
            self.page.mouse.click(box["x"] + box["width"] * fx, box["y"] + box["height"] * fy)
            time.sleep(0.2)
            if self.page.evaluate("id => (document.querySelector('#inspector h2, #inspector h3')?.textContent ?? '').split(' ').includes(id)", module):
                return
        raise RuntimeError(f"cannot select {module}")

    def paint(self, module, colour):
        """A part that is plugged in or small is grabbed by its body, a case beside its controls."""
        hit = self.page.locator(f'.module[data-id="{module}"] .case')
        if hit.count():
            box = hit.bounding_box()
            self.page.mouse.click(box["x"] + box["width"] - 5, box["y"] + box["height"] / 2)
        else:
            self.click(f'.module[data-id="{module}"] .hit')
        time.sleep(0.2)
        self.page.click(f'[data-paint="{colour}"]')
        self.film(0.4)

    def unselect(self):
        box = self.page.locator("#board").bounding_box()
        self.page.mouse.click(box["x"] + 8, box["y"] + box["height"] - 8)

    def drag(self, start, end, steps=10):
        self.page.mouse.move(*start)
        self.page.mouse.down()
        for i in range(1, steps + 1):
            self.page.mouse.move(start[0] + (end[0] - start[0]) * i / steps, start[1] + (end[1] - start[1]) * i / steps)
            self.shot()
        self.page.mouse.up()
        self.shot()

    def turn(self, module, knob, degrees, steps=12):
        """Turns a knob on the board the way the mouse does it, around its middle."""
        x, y = self.middle(f'.module[data-id="{module}"] [data-knob="{knob}"] circle')
        at = lambda a: (x + 30 * math.sin(math.radians(a)), y - 30 * math.cos(math.radians(a)))
        self.page.mouse.move(x, y - 4)
        self.page.mouse.down()
        self.page.mouse.move(*at(0))
        for i in range(1, steps + 1):
            self.page.mouse.move(*at(degrees * i / steps))
            self.shot()
        self.page.mouse.up()

    def wire(self, start, end):
        self.click(f'[data-pin="{start}"]')
        self.shot()
        time.sleep(0.2)
        self.click(f'[data-pin="{end}"]')
        self.film(0.5)

    def type(self, line, every=3):
        for i, letter in enumerate(line):
            self.page.keyboard.type(letter)
            if i % every == 0:
                self.shot()
        self.page.keyboard.press("Enter")
        self.film(0.6)

    # --- recording ----------------------------------------------------------
    def shot(self):
        self.frames.append(Image.open(io.BytesIO(self.page.screenshot())).convert("RGB").resize(SIZE, Image.LANCZOS))
        self.times.append(time.monotonic())

    def film(self, seconds):
        end = time.monotonic() + seconds
        while True:
            self.shot()
            if time.monotonic() >= end:
                return
            time.sleep(0.1)

    def save(self, path):
        picked = self.frames[::6]
        sheet = Image.new("RGB", (SIZE[0], SIZE[1] * len(picked)))
        for i, frame in enumerate(picked):
            sheet.paste(frame, (0, i * SIZE[1]))
        fixed = [bytes.fromhex(c[1:]) for c in FIXED]
        base = sheet.quantize(colors=COLOURS - len(fixed), method=Image.Quantize.MEDIANCUT)
        colours = bytes(base.getpalette()[: 3 * (COLOURS - len(fixed))]) + b"".join(fixed)
        palette = Image.new("P", (1, 1))
        palette.putpalette(colours + colours[:3] * (256 - len(colours) // 3))
        frames = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in self.frames]
        durations = [max(60, round((b - a) * 100) * 10) for a, b in zip(self.times, self.times[1:])] + [1500]
        frames[0].save(path, save_all=True, append_images=frames[1:], duration=durations, loop=0, optimize=True)


def circuit(name, modules, wires=()):
    return {"circuits": 1, "name": name, "modules": modules, "wires": list(wires)}


def first_light(s):
    """The resistor decides how bright the LED is."""
    s.plan(False)
    s.sample("first")
    s.click('.module[data-id="r1"] .hit')
    s.film(0.8)
    for ohms in ("1000", "4700", "22000", "1000", "330"):
        s.page.select_option("#value", ohms)
        s.film(0.8)


def core(s):
    """Too much current burns the LED, Replace brings a new one."""
    s.plan(False)
    s.sample("burn")
    s.film(0.8)
    s.click('[data-power="psu1"]')
    s.film(2.5)
    s.click('.module[data-id="d1"] .hit')
    s.film(1.2)
    s.click('[data-power="psu1"]')
    s.film(0.4)
    s.click('.module[data-id="r1"] .hit')
    s.page.select_option("#value", "470")
    s.film(0.8)
    s.click('.module[data-id="d1"] .hit')
    s.click('[data-do="replace"]')
    s.film(0.6)
    s.click('[data-power="psu1"]')
    s.film(1.5)


def wires(s):
    """Modules anywhere, wires from pin to pin."""
    s.plan(False)
    s.load(circuit("Wires", [
        {"id": "psu1", "type": "supply", "at": [1, 3]},
        {"id": "r1", "type": "resistor", "at": [13, 4], "settings": {"ohms": 330}},
        {"id": "d1", "type": "led", "at": [21, 10]}]))
    s.film(0.6)
    x, y = s.middle('.module[data-id="d1"] .hit')
    step = s.middle('[data-pin="r1.b"]')
    s.drag((x, y), (x, step[1] + 12), 10)
    s.wire("psu1.plus", "r1.a")
    s.wire("r1.b", "d1.anode")
    s.wire("d1.cathode", "psu1.minus")
    s.film(1)
    x, y = s.middle('.module[data-id="d1"] .hit')
    s.drag((x, y), (x + 60, y + 90), 10)
    s.film(1)


def breadboard(s):
    """Parts plug in, the board moves with everything on it, the potentiometer dims."""
    s.plan(False)
    s.sample("dimmer")
    s.film(0.8)
    pot = s.page.locator('.module [data-knob="position"]').first.evaluate("e => e.closest('.module').dataset.id")
    s.turn(pot, "position", 110)
    s.film(0.5)
    s.turn(pot, "position", -220, 20)
    s.film(0.5)
    s.turn(pot, "position", 160)
    s.unselect()
    box = s.page.locator('.module[data-id="bb1"] .case').bounding_box()
    start = (box["x"] + box["width"] - 20, box["y"] + box["height"] / 2)
    s.drag(start, (start[0] + 50, start[1] + 80), 10)
    s.film(0.4)
    s.drag((start[0] + 50, start[1] + 80), start, 10)
    s.film(1)


def bench(s):
    """Supply and multimeters: every reading of a series circuit."""
    s.plan(False)
    s.sample("series-measured")
    s.film(1.2)
    s.turn("psu1", "volts", 80, 14)
    s.film(1)
    s.turn("psu1", "volts", -110, 18)
    s.film(0.8)
    meters = s.page.eval_on_selector_all(".module:has(.mode)", "all => all.map(m => m.dataset.id)")
    for meter, colour in zip(meters, ("red", "yellow", "green", "blue")):
        s.paint(meter, colour)
    s.unselect()
    s.film(1.2)


def times(s):
    """Generator and oscilloscope."""
    s.plan(False)
    s.sample("lowpass")
    s.film(1.2)
    for wave in ("sine", "triangle", "square"):
        s.click(f'[data-wave="{wave}"]')
        s.film(1.1)
    s.turn("osc1", "timebase", 30, 6)
    s.film(1.2)
    s.turn("osc1", "timebase", -30, 6)
    s.film(1)


def semiconductors(s):
    """Two transistors take turns, the schematic draws itself."""
    s.plan(True)
    s.sample("flipflop")
    s.film(3)
    s.press("#enlarge")
    s.film(3)
    s.press("#enlarge")
    s.film(1.5)


def chips(s):
    """A counter drives the display."""
    s.plan(False)
    s.sample("digit")
    s.film(3)
    s.click('.module[data-id="u1"] .hit')
    s.film(1.5)
    s.click('.module[data-id="seg1"] .hit')
    s.click('[data-light="green"]')
    s.film(1.5)
    s.paint("u1", "blue")
    s.unselect()
    s.plan(True)
    s.press("#enlarge")
    s.film(2.5)
    s.press("#enlarge")
    s.plan(False)


def console(s):
    """A circuit built by typing."""
    s.plan(False)
    s.press("#new")
    s.discard()
    s.page.keyboard.press("Control+k")
    time.sleep(0.4)
    s.shot()
    for line in ["add supply", "add resistor r1 330", "add led d1 green", "wire psu1.plus r1.a",
                 "wire r1.b d1.anode", "wire d1.cathode psu1.minus"]:
        s.type(line)
        s.press("#fit")
    s.type("measure d1.anode d1.cathode")
    s.film(1.5)


def files(s):
    """Samples and the circuit as text."""
    s.plan(False)
    s.sample("chaser")
    s.film(2)
    s.press("#edit")
    time.sleep(0.4)
    s.fit()
    s.film(2)
    for sample in ("series-measured", "nightlight", "amplifier"):
        s.sample(sample)
        s.film(1.4)


def feedback(s):
    """Current dots, a motor with a load, a lamp."""
    s.plan(False)
    s.sample("motor")
    s.film(2)
    s.select("m1")
    if s.page.locator("#brake").count():
        for load in (30, 60, 90, 10):
            s.page.locator("#brake").evaluate("(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }", load)
            s.film(1)
    s.sample("bulb")
    s.film(0.6)
    s.click('[data-toggle="s1"]')
    s.film(2.5)


def misc(s):
    """The sequencer: colours and the knobs of the scope."""
    s.plan(False)
    s.load(ROOT / "samples" / "Sequencer.json")
    s.film(1.6)
    for module, colour in (("bb1", "black"), ("bb2", "blue"), ("sp1", "red"), ("psu1", "yellow"), ("gen1", "green"), ("osc1", "black")):
        s.select(module)
        s.page.click(f'[data-paint="{colour}"]')
        s.film(0.4)
    s.unselect()
    s.turn("osc1", "vdiv1", 70, 8)
    s.turn("osc1", "vdiv2", -70, 8)
    s.film(1)
    s.paint("u1", "red")
    s.paint("u2", "orange")
    s.unselect()
    s.plan(True)
    s.press("#enlarge")
    s.film(3)
    s.press("#enlarge")
    s.plan(False)
    s.film(0.8)


def dip_switch(s):
    """Every lever lights its own LED, the schematic shows the contacts."""
    s.plan(False)
    s.sample("dip")
    s.film(0.6)
    for lever in (1, 2, 3, 4, 2):
        s.click(f'[data-lever="dip1 s{lever}"]')
        s.film(0.7)
    s.plan(True)
    s.press("#enlarge")
    s.film(2.5)
    s.press("#enlarge")
    s.plan(False)
    s.film(0.5)


def analog_switch(s):
    """The levers close the switches of the 74HC4066, which change the pitch of a 555."""
    s.plan(False)
    s.sample("pitches")
    s.film(1.5)
    for lever in (1, 2, 1, 3, 4, 3):
        s.click(f'[data-lever="dip1 s{lever}"]')
        s.film(1.2)


def shift_register(s):
    """Shift register by hand, then the pattern that runs by itself."""
    s.plan(False)
    s.sample("shift")

    def push(button):
        s.page.mouse.move(*s.middle(f'[data-press="{button}"]'))
        s.page.mouse.down()
        s.film(0.15)
        s.page.mouse.up()
        s.film(0.25)

    def data():
        s.page.keyboard.down("Shift")
        s.click('[data-press="btn1"]')
        s.page.keyboard.up("Shift")
        s.film(0.3)

    data()  # kept down: ones
    for _ in range(3):
        push("btn2")
    push("btn3")
    s.film(0.6)
    data()  # released: zeros
    for _ in range(2):
        push("btn2")
    push("btn3")
    s.film(0.6)
    push("btn4")
    push("btn3")
    s.film(0.6)
    s.sample("shift-run")
    s.film(5)


# by phase; the place in the list is the number of the picture
PHASES = [*range(1, 13), 14, 15, 16]
SCENES = [first_light, core, wires, breadboard, bench, times, semiconductors, chips, console, files, feedback, misc,
          dip_switch, analog_switch, shift_register]


def open_app(browser, width, height):
    context = browser.new_context(viewport={"width": width, "height": height})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(APP)
    time.sleep(0.6)
    if not LIGHT:
        page.check("#dark")
    if not CLASSIC:
        page.check("#modern")
    return context, page, errors


def title_picture(browser):
    """images/title.png: the whole app with its toolbar."""
    context, page, errors = open_app(browser, 1280, 800)
    scene = Scene(page)
    scene.plan(True)
    sequencer = json.loads((ROOT / "samples" / "Sequencer.json").read_text())
    for module in sequencer["modules"]:
        colour = {"u1": "red", "u2": "orange", "bb2": "blue", "psu1": "yellow", "gen1": "green", "sp1": "red"}.get(module["id"])
        if colour:
            module.setdefault("settings", {})["paint"] = colour
    scene.load(sequencer)
    page.mouse.move(640, 500)
    page.mouse.wheel(-120, 0)  # into the middle, beside the schematic
    time.sleep(1.5)
    page.screenshot(path=OUT / "title.png")
    if errors:
        raise RuntimeError(f"title: {errors}")
    context.close()


def main():
    numbers = [int(a) for a in sys.argv[1:] if a.isdigit()]
    wanted = numbers or PHASES
    OUT.mkdir(exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        for number in wanted:
            width = WIDE.get(number, VIEW)
            context, page, errors = open_app(browser, width, width * 3 // 4)
            # the toolbar would take half of the picture
            page.add_style_tag(content="header { position:absolute; left:-9999px; width:900px; }")
            time.sleep(0.3)
            scene = Scene(page)
            picture = PHASES.index(number)
            SCENES[picture](scene)
            if errors:
                raise RuntimeError(f"phase {number}: {errors}")
            path = OUT / f"CircuitsR{picture}.gif"
            scene.save(path)
            print(f"{path.name}: {len(scene.frames)} frames, {path.stat().st_size / 1e6:.2f} MB", flush=True)
            context.close()
        if not numbers or "title" in sys.argv:
            title_picture(browser)
        browser.close()


if __name__ == "__main__":
    main()
