# Circuits

<img src="images/icon.png" width="128" alt="Circuits icon">

A tinkering board for electronic circuits, built as a single-page app by Bart4223.
Every part is a module on the board, from a single resistor or LED to ICs and whole bench instruments
such as a power supply or a multimeter. Wires connect their pins, and the circuit runs.

**Status:** Phases 0–11 done, Phase 12 in test. See [ToDo.md](ToDo.md).

## Quick start
Open `dist/Circuits.html` in a browser. The board starts with a supply and a breadboard with a resistor and an LED. All samples are built on the breadboard.

| Action | How |
|---|---|
| Add a module | **+ Supply**, **+ Battery**, **+ Multimeter**, **+ Resistor**, **+ Potentiometer**, **+ LED**, **+ LDR**, **+ Diode**, **+ NPN**, **+ PNP**, **+ Ground**, **+ Breadboard** |
| Plug in | Drag a resistor, potentiometer, LED or ground onto the breadboard so that its legs sit in holes |
| Connected holes | Hover over a hole |
| Move | Drag it, or select it and use the arrow keys |
| Rotate, delete | `R`, `Del`, or the buttons of the inspector |
| Wire | Drag from pin to pin, or click one pin and then the other |
| Wire colour | Click the wire |
| Name a module | Select it and type into **Name**; an empty field shows the id again |
| Move a wire | Select it and drag one of its ends to another pin |
| Shape a wire | Select it and drag its middle; **Straight**, **Hanging** and **All like this** are in the panel |
| Wire thickness | Select the wire and use the **Thickness** slider |
| Supply | Turn the **V** and **A limit** knobs type the numbers in the panel or pick 1.5, 3.3, 5, 9, 12 or 24 V |
| Swap sockets | Select a supply, battery or multimeter and press **⇄ Swap sockets**; the wires follow |
| Sockets on the left | Select a supply and press **Sockets left**, for a supply right of the board |
| Multimeter | Wire **COM** and **VΩA**, pick **V**, **A** or **Ω** on the meter; **A** goes in series and has a 400 mA fuse |
| Resistor value | Select the resistor |
| Potentiometer | Select it, choose the value, turn its knob with the mouse or use the slider |
| LED colour | Select the LED: red, yellow, green, blue, white, each with its own voltage |
| Supply on or off | The round button on the supply |
| Move the view | Drag the empty board, or scroll |
| Sockets of the scope | **Swap CH1 and CH2** and **GND left/right** in the panel; wires go along |
| Size of an instrument or the motor | Drag the corner of the selected one, or choose **Size** in the panel |
| Zoom | Pinch, mouse wheel, **−** **+**, **Fit** |
| Undo, redo | `Cmd/Ctrl+Z`, with `Shift` for redo |
| Diode, transistors | The ring marks the cathode of a diode; a transistor shows C, B and E below its legs |
| Light sensor | Select it and move **Light**: its resistance goes from 1 MΩ (dark) to 200 Ω (bright) |
| Schematic | The view at the bottom right draws the circuit diagram by itself: plus above, 0 V below. Click a part to select it, drag its top left corner to resize it, **⤢** fills the whole board; zoom and move the plan like the board, double click shows all of it again; the box **Schematic** hides it |
| Push button | Hold it to close; Shift-click keeps it down until the next click, so that several can be pressed together |
| Chips | **+ 555**, **+ Gates**, **+ Inverters**, **+ Op-amp**, **+ 4017**, **+ 4026**, **+ 7-Segment**: plug them across the trough. Select one for its pins with their voltages; pointing at a pin name explains it |
| Samples | **Samples…**, the footer says what to try |
| Switch, button | Click the switch, hold the cap of the button; the panel offers colours for the housing of the switch and the cap of the button |
| Any colour | Next to the fixed colours of LEDs, 7-segment display, supply, battery, breadboard, generator, potentiometer, scope and its two channels, buzzer, speaker, motor, switch, button and wires a colour wheel takes any colour; an LED of its own colour has the voltage of the usual LED closest in hue |
| Oscilloscope | Wire CH1, CH2 and GND, turn the time knob, click CH1 or CH2 to switch a channel off and on, set volts per division in the panel |
| Generator | Choose the wave and Hz, kHz or MHz on its face, turn frequency and amplitude. Fast signals slow the time down |
| Time | **Pause**, **Step**, **Real time** or slow motion |
| Save, load | **Save** or `Cmd/Ctrl+S`, **Load** (JSON files) |
| Edit as text | **Editor**: change the JSON, then **Apply** |
| Keep the board for the next start | **Restore** (on by default) |
| Lamp, buzzer, motor | **+ Lamp**, **+ Buzzer** (active with its own tone, or passive for a generator or 555), **+ Motor** with a **Load** slider, a choice of case colours and sockets that can trade places |
| Current | Dots wander along the wires from plus to minus, faster with more current; the box **Current** hides them |
| Speaker, LM386 | **+ Speaker** (8 Ω, sounds with the shape of its signal) and **+ LM386** (audio amplifier, gain 20, 200 with a capacitor between pins 1 and 8) |
| Sound | Buzzers, speakers and motors are heard after the first click (a motor higher and louder the faster it turns); the box **Sound** switches them off |
| Type commands | **Console** or Ctrl+K / ⌘K, see below |

Too much current burns a part out. Before that a blinking **!** and a line in the footer warn you. **Replace** in its inspector brings a new one, so does **Undo**.
**New**, **Load**, a sample and **Apply** of another circuit ask first if something is not saved.

A circuit file:
```json
{
  "circuits": 1,
  "name": "First light",
  "modules": [
    { "id": "r1", "type": "resistor", "at": [12, 4], "settings": { "ohms": 330 } },
    { "id": "d1", "type": "led", "at": [21, 4] }
  ],
  "wires": [["r1.b", "d1.anode", "yellow"]]
}
```

## Idea
[Sonority](https://github.com/bart4223/Sonority) is a rack of modules with cables. Circuits takes the same
feel to the electronics bench, with two differences:

- **Modules have any size.** A resistor is tiny, an IC is a bit larger, a multimeter is a big box.
  They sit freely on a grid instead of in rack rows.
- **Wires have no direction.** A pin is neither input nor output. Voltages and currents result from the
  whole circuit at once.

## How it should feel
1. Put a **Power supply**, a **Resistor** and an **LED** on the board.
2. Wire `+` → resistor → LED → `−` and switch the supply on. The LED glows.
3. Hold the probes of the **Multimeter** to two pins and read the voltage.
4. Swap the resistor for a smaller one. The LED gets brighter, or burns out.

### Console
Open it with the **Console** button or Ctrl+K / ⌘K, close it with Escape. Drag the grip at its top edge to make it
higher or lower (double click: usual height).
```
add supply
add resistor r1 330
add led d1 red
wire psu1.plus r1.a
wire r1.b d1.anode
wire d1.cathode psu1.minus
set psu1.voltage 9v
measure d1.anode d1.cathode
```
| Command | Does |
|---|---|
| `add`, `remove`, `name`, `move`, `rotate`, `replace` | Modules; values like `4k7`, `100n`, `2kHz` |
| `wire`, `unwire` | Wires, with a colour if wanted |
| `plug r1 c5` | Puts the first leg of a part into a breadboard hole |
| `set`, `press`, `release` | Values and push buttons |
| `measure`, `list` | Voltages, modules and wires |
| `pause`, `run`, `speed 1/10` | Time |
| `new`, `save`, `load`, `sample`, `undo`, `redo`, `edit`, `fit` | The board and its files |

`application.dark on|off|auto` switches dark mode (also the **Dark** checkbox), `auto` follows the system.
`help` shows all commands, `help 555` or `help r1` the pins and values of a part. Tab completes, → takes the
grey suggestion, ↑ and ↓ repeat earlier lines. One table in `src/core/console.ts` is the source for running,
help, completion and suggestions.

## Planned use
- **Board:** drag modules, rotate them, zoom and pan, everything snaps to the grid
- **Two ways to build:** wire pins directly, or plug parts into a **Breadboard** module with connected hole rows;
  both work together in one circuit
- **Look:** parts look like real parts, with a small schematic symbol as overlay in the top corner (can be hidden)
- **Realistic behaviour:** every part has its limits (power, current, voltage, polarity). Overload it and it
  gets hot or burns out; **Replace** or **Undo** brings it back
- **Slow motion:** run fast circuits slowed down and watch them work
- **Wires:** drag from pin to pin, coloured like jumper wires, drawn as splines
- **Values:** click a part to set it (resistance, capacitance, LED colour); resistors show their colour rings
- **Undo / Redo** and **New**
- **Console** with suggestion and Tab completion (see above)
- **Circuit files** (JSON), built-in samples, editor with help and live validation, restore on start
- **Dark mode** following the system or set by hand, "Modern look" checkbox

## Modules (planned)
| Group | Modules | Phase |
|---|---|---|
| Basics | Resistor, Potentiometer, LED, Ground, Breadboard | 1–3 |
| Bench | Power supply, Battery, Multimeter | 5 |
| Time | Capacitor, Switch, Push button, Oscilloscope, Function generator | 6 |
| Semiconductors | Diode, Transistor (NPN, PNP), Potentiometer, LDR | 7 |
| ICs | Logic gates, 555, Op-amp, Counter, 7-segment display | 8 |
| Output | Lamp, Buzzer, Motor | 11 |
| Audio | Speaker, LM386 amplifier | 12 |

## Goals
- Tinker and understand: build, measure, change, see what happens
- Parts behave realistically, including their limits and what happens beyond them
- Small modules that can be understood and tested on their own
- Look and feel like Sonority

### Not (yet) goals
- Precision of a professional simulator (SPICE)
- PCB layout or manufacturing data
- Microcontrollers and their code
- Radio frequency, tolerances, temperature effects

## Under the hood (draft)
### Build
```
npm install
npm test        # core tests
npm run check   # type check
npm run build   # dist/Circuits.html
```
### Domain
| Term | Meaning |
|---|---|
| Module | Anything on the board. Has a type, a size in grid units, pins and settings. |
| Pin | A connection point of a module. A breadboard hole is a pin too. |
| Wire | Connects two pins. |
| Net | All pins that are connected by wires, breadboard rows or plugged-in legs. Has one voltage. |
| Circuit | Modules and wires. This is what a file stores. |
| Element | The electrical primitive: resistor, source, diode, capacitor, switch. |
| Rating | What a part withstands. Beyond it, the part is damaged. |
| Solver | Computes the net voltages and source currents for one time step. |

A **module** is what you see, an **element** is what the solver calculates. A resistor module is one
element. A 555 or a multimeter is a module made of several elements plus some logic. So the size and look
of a module have nothing to do with the math.

```
Module (board)  →  Elements  →  Nets  →  Solver  →  voltages and currents  →  Module (display)
```

### Solver
Sonority processes modules one after another along the signal flow. That does not work here, because
every part influences every other one. Circuits uses **Modified Nodal Analysis**:

- one equation per net and per voltage source, solved as a linear system
- diodes, LEDs and transistors are not linear: the system is solved repeatedly until it settles (Newton-Raphson)
- capacitors are replaced per time step by a source and a resistor (companion model)
- digital ICs and the 555 are behaviour models that drive their output pins, not transistor circuits

### Architecture
```
src/core      elements, nets, solver, modules, circuit files (no DOM, tested with node:test)
src/worker    Web Worker: advances the simulation in time
src/ui        board, modules, wires, instruments, console
dist/Circuits.html   single file built with esbuild
samples/      circuit files to load
images/       icon and pictures for README and wiki
tests/        core tests
tools/        scripts for pictures
```
TypeScript throughout. The UI sends changes (add module, wire, set value) to the worker, the worker sends
voltages and currents back.
