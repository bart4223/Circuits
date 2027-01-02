# Circuits – ToDo (Bart4223) · Phases 0–17 done, 18–23 planned

Status: [x] done · [ ] open. Each phase is tested before the next one starts.

## Phase 0 – Preparation  (done)
- [x] Goal and scope
- [x] Domain and solver draft
- [x] Phase plan
- [x] Open questions answered

## Decisions
| # | Question | Decision |
|---|---|---|
| 1 | Wires from pin to pin, or a breadboard? | Both |
| 2 | Parts that look real, or schematic symbols? | Both: real look, symbol as a small overlay in the top corner |
| 3 | Do parts behave realistically? | Yes, overloaded parts break |
| 4 | Fast circuits? | Selectable slow motion |

## Phase 1 – First light (spike)  (done)
Question: can a small solver run fast enough in a Web Worker, in the artifact and in the Mac app?
- [x] Linear solver with Newton-Raphson for one LED
- [x] Fixed circuit: 9 V, resistor, LED; resistor adjustable, LED brightness follows the current
- [x] Worker code embedded in the single HTML file
- [x] Speed test with a generated circuit of about 100 nets
- Done when: the current matches the reference calculation and the worker runs in browser, artifact and Mac app.
- [x] Browser (local file, Chromium): current matches the reference, worker runs from a blob URL
- [x] Test in the Mac app: worker runs from a blob URL, 6,261 time steps per second at 100 nets (0.6 times real time)
- [x] LED gets brighter and darker with the resistor
- Result so far: about 5,000 time steps per second at 100 nets and 25 LEDs (cloud machine), half real time
  with steps of 0.1 ms. Enough for switching and blinking; fast circuits use slow motion.
  Phase 2 looks for more speed.

## Phase 2 – Core  (done)
Question: does the split into modules and elements hold up?
- [x] Module definition (size, pins, settings, elements)
- [x] Nets from wires, ground, detection of open and short circuits
- [x] Elements: resistor, voltage source, current source, diode, switch
- [x] Time steps in the worker
- [x] Ratings per part and damage state
- [x] Internal resistance of sources
- [x] Tests against hand-calculated circuits (voltage divider, parallel resistors, LED)
- [x] Faster solver: elimination is planned once per wiring; 22,000 instead of 5,000 time steps per second
  at 100 nets (cloud machine), 2 times real time with steps of 0.1 ms
- [x] Fixed circuit with burn out, "Replace", open and short circuit to try it
- [x] Speed in the Mac app: 29,226 time steps per second at 100 nets (2.9 times real time)
- [x] Test burn out, Replace, open and short circuit

## Phase 3 – Board and wires  (done)
Question: does building feel good?
- [x] Grid with zoom and pan, modules of any size
- [x] Add, move, rotate, remove; no overlapping
- [x] Wires from pin to pin as splines (from Sonority), colours
- [x] Resistor (with colour rings), LED, Ground
- [x] Symbol overlay, can be hidden
- [x] Overloaded resistor and LED break visibly, "Replace"
- [x] Undo, Redo, New
- [x] Dark mode, "Modern look"
- [x] Simple supply (9 V, on/off) so that the board has power; more settings follow in Phase 5
- [x] The speed test of the spike is gone
- [x] Test in the Mac app, including scrolling and zooming with the trackpad

## Phase 4 – Breadboard  (done)
Question: do plugging and wiring work together?
- [x] Breadboard module with connected rows and power rails
- [x] Plug parts into holes, legs snap; move the board with everything on it
- [x] Wires between holes and pins of other modules
- [x] Connected holes light up under the pointer
- [x] All samples built on the breadboard
- [x] LED colours with their forward voltages
- [x] Own names for modules
- [x] Potentiometer with a "Dimmer" sample
- [x] Move the ends of a wire to other pins
- [x] Bend wires or make them straight
- [x] Adjustable wire thickness
- [x] Test plugging, moving and wiring in the Mac app

## Phase 5 – Bench instruments  (done)

- [x] Power supply: voltage, current limit (CC), on/off, with knobs
- [x] Buttons for common voltages
- [x] Swap the sockets of supply, battery and multimeter
- [x] Sockets of the supply on the left or right side
- [x] Battery: 1.5 V, 4.5 V, 9 V, breaks when shorted
- [x] Multimeter: volts, amps (with fuse), ohms, wired with two leads
- [x] Samples "Measuring", "Current limit" and "On battery"
- [x] Samples for series and parallel circuit with all readings
- [x] Samples for series and parallel resistance with the ohmmeter
- [x] Test supply, battery and multimeter in the Mac app

## Phase 6 – Time  (done)

- [x] Capacitor (bursts above 25 V or the wrong way round), switch, push button
- [x] Oscilloscope with two channels, a rising-edge trigger and a time knob
- [x] Function generator: square, sine, triangle, 0.1 Hz to 10 MHz (Hz, kHz, MHz)
- [x] Slow motion (1/10, 1/100, 1/1000), pause, single step
- [x] Samples "Charging a capacitor", "Afterglow", "Blinking" and "Low-pass filter"
- [x] Instruments can be resized one by one (75 % to 200 %)
- [x] Test capacitor, switch, button, generator, oscilloscope and slow motion in the Mac app

## Phase 7 – Semiconductors  (done)
- [x] Diode, NPN and PNP transistor
- [x] Potentiometer (done early, after Phase 4)
- [x] Light-dependent resistor
- [x] Sample: blinking circuit with two transistors
- [x] Further samples: rectifier, transistor switch, night light
- [x] Schematic of the circuit as a small view in the corner, drawn from the wiring
- [x] The view can be resized freely, the plan inside zoomed and moved
- [x] Test diode, transistors, light sensor, the new samples and the schematic in the Mac app

## Phase 8 – ICs  (done)
- [x] Logic gates (74HC00, 08, 32, 86), inverters (74HC04), 555, op-amp
- [x] Counters (4017, 4026), 7-segment display
- [x] Pin names and help per module
- [x] Chips as blocks in the schematic
- [x] Samples: 555 blinker, running light, counting to 9, logic gate, amplifier
- [x] Test the chips, their samples and the schematic in the Mac app

## Phase 9 – Console  (done)
- [x] Command table as single source (console, help, completion, suggestion)
- [x] Commands to build, wire, set, measure, control the time and handle files
- [x] Console with history, Tab completion and grey suggestion; button, Ctrl+K / ⌘K, Escape
- [x] `application.dark on|off|auto` and the **Dark** checkbox
- [x] Height of the console adjustable by a grip at its top edge
- [x] Test in the Mac app

## Phase 10 – Files and samples  (done, pulled forward)
- [x] Save/load as JSON, restore on start, question before unsaved changes are replaced
- [x] Editor with help and live validation
- [x] Several samples
- [x] App icon: browser tab, Dock of the Mac app, button to install it
- [x] Test in the Mac app: save, load, restore after a restart, Dock icon

## Phase 11 – Feedback  (done)
- [x] Damage for switch, push button and generator; blinking warning and footer text before a part burns out
- [x] Lamp (cold and hot filament), active and passive buzzer with sound, motor with back EMF and load
- [x] Current flow shown on the wires
- [x] Samples: Light bulb, Motor, Doorbell, Tones
- [x] The motor can be resized and is heard, depending on its speed
- [x] Case colour of the motor, sockets can be swapped
- [x] Colour of the switch and of the button
- [x] Any colour everywhere a colour can be chosen
- [x] Colour of the buzzer
- [x] Test in the Mac app

## Phase 12 – Misc  (done)
- [x] Speaker (8 Ω): sounds as loud and as shaped as its signal, burns out with too much power
- [x] Audio amplifier LM386 (gain 20, 200 with a capacitor)
- [x] Sample: generator, volume potentiometer, LM386, speaker and scope
- [x] Sockets of the scope can trade places
- [x] Colour of the scope
- [x] Colour of the supply and the battery
- [x] Colour of the breadboard
- [x] Colours of the two scope channels
- [x] Colour of the generator and the potentiometer
- [x] Knobs for the volts per division of CH1 and CH2 on the scope
- [x] Test in the Mac app

## Phase 13 – Wiki  (done)
- [x] One short GIF per phase, GitHub wiki
- [x] `tools/make_gifs.py` kept in the project

## Phase 14 – DIP switch  (done)
- [x] DIP switch with 4 or 8 positions, plugs across the trough of the breadboard, each switch clicked on its own
- [x] Colour of the case, label, schematic symbol with one contact per position
- [x] Console: set a single position
- [x] Sample: four switches light four LEDs, with pull-down resistors
- Done when: the sample works and a position survives save and load.

## Phase 15 – Analog switch 74HC4066  (done)
- [x] Four switches in a DIP14, each closed by its control input, signals pass in both directions
- [x] On resistance that depends on the supply, almost open when off
- [x] Supply 2 to 10 V, burns with too much voltage or current through a switch
- [x] Pin help, colour, block in the schematic
- [x] Sample: the DIP switch chooses which resistors set the pitch of a 555
- Done when: a sine passes a closed switch unchanged on the scope and is gone when it is open.

## Phase 16 – Shift register 74HC595 and LED bar  (done)
- [x] DIP16 with SER, SRCLK, RCLK, SRCLR and OE; QH' to chain a second one
- [x] Shift register and output register are separate: the outputs change only with RCLK
- [x] Supply 2 to 6 V, limits per output (35 mA) and for the whole chip (70 mA)
- [x] Inspector shows the bits in both registers
- [x] LED bar with 8 or 10 segments, one anode and one cathode per segment, plugs in across the trough
- [x] Colour of the LED bar, each segment burns out on its own like a single LED, block in the schematic
- [x] Sample: fill the LED bar by hand with buttons for data, clock and latch
- [x] Sample: running pattern from the generator, two chips in a chain
- Done when: a byte shifted in by hand appears on the LED bar with the latch, and passes on to the second chip.

## Phase 17 – Wiki update  (done)
- [x] One short GIF each for phases 14 to 16, wiki text extended
- [x] `tools/make_gifs.py` extended, pictures numbered without a gap
- Done when: the wiki shows the three new phases.

## Phase 18 – Own modules: the core  (open)
A module is a circuit with ports. Before the simulation it is unfolded into its inner parts (`m1/r1`, `m1/u1`),
so the solver, the chips and the damage model stay as they are.
- [ ] A part `port`: a named terminal that marks what is reachable from outside
- [ ] Definition of a module (name, inner modules and wires, ports), unfolding in `netlist.ts`, unused holes left out
- [ ] Circuit files carry the definitions they use; errors are readable (no port, double port name, unknown module)
- Not allowed inside: supply, battery, ground, instruments, another own module
- Done when: tests show that two instances behave like the same circuit built flat, and such a file loads.

## Phase 19 – Own modules: make and use  (open)
- [ ] "Save as module" turns the whole board into a module: name and colour
- [ ] It is drawn as a DIP package with its port names and plugs into a breadboard; the ports give the pin order
- [ ] "Own" group in the toolbar, inspector, console (`add <name>`)
- Done when: a shift register stage built once can be placed twice and chained.

## Phase 20 – Own modules: library and editing  (open)
- [ ] Modules are kept in the browser and offered in every circuit; a file brings its own along
- [ ] "Edit module" opens its circuit, "Done" returns; every instance follows
- [ ] Rename and remove (not while it is used); a file and the library with different modules of one name
- Done when: a module made in one circuit can be used and changed in another.

## Phase 21 – Own modules: inside, schematic, sample  (open)
- [ ] Inner parts heat up and burn; the module shows it and says which part, Replace renews the whole module
- [ ] Schematic draws a block with the port names
- [ ] A sample built from own modules
- Done when: a burnt module can be found and replaced, and the sample runs.

## Phase 22 – Own modules: front panel  (open)
- [ ] Chosen LEDs, LED bars, switches and buttons inside show on the case and can be operated
- [ ] Such a module is a box of its own size instead of a DIP package
- Done when: a shift register stage with its LED bar is one module and its LEDs are visible.

## Phase 23 – Wiki update  (open)
- [ ] GIFs and wiki text for phases 18 to 22
- Done when: the wiki shows own modules.

## Ideas for later
- Own modules inside own modules
- Microcontroller module
