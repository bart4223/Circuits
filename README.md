# Circuits

<img src="images/icon.png" width="128" alt="Circuits icon">

A tinkering board for electronic circuits, built as a single-page app by Bart4223.
Every part is a module on the board, from a single resistor or LED to ICs and whole bench instruments
such as a power supply or an oscilloscope. Wires connect their pins, and the circuit runs.
Parts behave like real ones: overload one and it burns out.

**Status:** Phases 0–15 done, 16 in test, 17 planned. See [ToDo.md](ToDo.md).
The [wiki](https://github.com/bart4223/Circuits/wiki) shows every phase as a short film.

## Quick start
1. Open `dist/Circuits.html` in a browser. It is a single file and needs no server.
2. The board starts with a supply and a breadboard with a resistor and an LED.
3. Load one of the examples with **Samples…**; the footer says what to try.

More circuits lie in [`samples/`](samples), open them with **Load**:

| File | What it does |
|---|---|
| `Tone Generator.json` | A 555 makes a tone, a key plays it, a potentiometer sets the pitch |
| `Sequencer.json` | A 4017 steps through four notes, each with its own potentiometer |
| `Light Theremin.json` | The pitch follows the light on a sensor |
| `Siren.json` | Two 555: a two-tone horn, or a howl with the **Wail** switch |

Browsers stay silent until the first click.

## Modules
| Group | Modules |
|---|---|
| Bench | Power supply, Battery, Multimeter, Function generator, Oscilloscope |
| Basics | Resistor, Potentiometer, Capacitor, Switch, Push button, Ground, Breadboard |
| Semiconductors | LED, Diode, NPN and PNP transistor, Light sensor (LDR) |
| ICs | 555, Logic gates, Inverters, Op-amp, LM386, Analog switch 74HC4066, Shift register 74HC595, Counters 4017 and 4026, 7-segment display |
| Output | Lamp, Buzzer, Speaker, Motor |

Add them with the buttons at the top.

## Working on the board
| Action | How |
|---|---|
| Plug in | Drag a small part onto the breadboard so that its legs sit in holes; chips go across the trough |
| Connected holes | Hover over a hole |
| Move | Drag it, or select it and use the arrow keys |
| Rotate, delete | `R`, `Del`, or the buttons of the inspector |
| Name a module | Select it and type into **Name**; an empty field shows the id again |
| Move the view, zoom | Drag the empty board or scroll; pinch, mouse wheel, **−** **+**, **Fit** |
| Undo, redo | `Cmd/Ctrl+Z`, with `Shift` for redo |
| Save, load | **Save** or `Cmd/Ctrl+S`, **Load** (JSON files) |
| Edit as text | **Editor**: change the JSON, then **Apply** |
| Keep the board for the next start | **Restore** (on by default) |
| Time | **Pause**, **Step**, **Real time** or slow motion |

**New**, **Load**, a sample and **Apply** of another circuit ask first if something is not saved.

### Wires
| Action | How |
|---|---|
| Wire | Drag from pin to pin, or click one pin and then the other |
| Move an end | Select the wire and drag one of its ends to another pin |
| Shape | Drag its middle; **Straight**, **Hanging** and **All like this** are in the panel |
| Colour, thickness | Select the wire |
| Current | Dots wander along from plus to minus, faster with more current; the box **Current** hides them |

### Instruments
| Module | How |
|---|---|
| Power supply | Turn **V** and **A limit**, type the numbers in the panel or pick 1.5, 3.3, 5, 9, 12 or 24 V; the round button switches it on and off |
| Multimeter | Wire **COM** and **VΩA**, pick **V**, **A** or **Ω** on the meter; **A** goes in series and has a 400 mA fuse |
| Oscilloscope | Wire CH1, CH2 and GND. A knob over each socket sets volts per division and time; click CH1 or CH2 to switch a channel off and on |
| Function generator | Choose the wave and Hz, kHz or MHz on its face, turn frequency and amplitude. Fast signals slow the time down |
| Sockets | **⇄ Swap** lets two sockets trade places, **Sockets left** or **GND left/right** moves them to the other side; the wires follow |
| Size | Drag the corner of a selected instrument or motor, or choose **Size** in the panel |

### Parts
| Part | How |
|---|---|
| Resistor, capacitor | Choose the value in the panel |
| Potentiometer | Choose the value, turn its knob with the mouse or use the slider |
| LED | Red, yellow, green, blue or white, each with its own voltage; the ring of a diode marks the cathode |
| Transistor | C, B and E are written on its package |
| Light sensor | Move **Light**: from 1 MΩ (dark) to 200 Ω (bright) |
| Switch, button | Click the switch; hold the cap of the button, Shift-click keeps it down |
| DIP switch | 4 or 8 contacts, plugs across the trough; click a lever, or `set dip1.s2 on`. Up to 100 mA per contact |
| Analog switch 74HC4066 | Supply 2 to 10 V; a high control input closes its switch. Signals stay between GND and VCC, at most 25 mA per switch |
| Shift register 74HC595 | Supply 2 to 6 V; SRCLK shifts, RCLK shows the bits on the outputs, QH' chains a second one. At most 35 mA per output and 70 mA in all |
| LED bar | 8 or 10 LEDs in one package, plugs across the trough; each needs its resistor and burns out on its own |
| Chips | Select one for its pins with their voltages; pointing at a pin name explains it |
| Lamp, motor | The motor has a **Load** slider |
| Buzzer | Active with its own tone, or passive for a generator or a 555 |
| Speaker, LM386 | The speaker (8 Ω) sounds with the shape of its signal; the amplifier has gain 20, or 200 with a capacitor between pins 1 and 8 |

Too much current burns a part out. Before that a blinking **!** and a line in the footer warn you.
**Replace** in its inspector brings a new one, so does **Undo**.

### Look and sound
- **Colours:** LEDs, LED bars, 7-segment display, ICs, supply, battery, multimeter, breadboard, generator, potentiometer, scope and its
  two channels, buzzer, speaker, motor, switch, DIP switch, button and wires have fixed colours and a colour wheel.
  An LED of its own colour has the voltage of the usual LED closest in hue
- **Schematic:** the view at the bottom right draws the circuit diagram by itself, plus above, 0 V below.
  Click a part to select it, drag its top left corner to resize it, **⤢** fills the whole board, double click
  shows all of it again. Parts have the colour they have on the board, the scope probes that of their channel
- **Boxes:** **Symbols**, **Schematic**, **Modern look**, **Dark**, **Current** and **Sound**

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

## Circuit files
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

It is meant for tinkering: build, measure, change, see what happens. It is not a professional simulator
(SPICE), makes no PCB layouts and knows no microcontrollers, radio frequency, tolerances or temperature.

## Under the hood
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
images/       the app icon and the pictures of the wiki
tools/        make_gifs.py, records the wiki pictures from the app (npm run gifs)
tests/        core tests
```
TypeScript throughout. The UI sends changes (add module, wire, set value) to the worker, the worker sends
voltages and currents back.
