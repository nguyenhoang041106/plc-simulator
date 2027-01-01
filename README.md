# PLC ladder simulator

A ladder logic editor with a simulated controller, machines to control and exercises, in one HTML file. It works offline and needs no installation. The controller is modelled on the Siemens S7-1200: tags with data types, a process image, IEC timers and counters, OB1, a startup block and functions.

Open `plc-simulator.html` with a double-click. It starts with a running motor starter.

![The mixing tank exercise running: ladder networks, the signal trace and the tank with its sensors](docs/mixing-tank.png)

## What it does

- **Editor.** Place instructions with a click, by dragging or from the keyboard. Parallel branches, output branches, several networks, copy and paste, undo. Tags can be defined while typing an operand.
- **Controller.** Edits do nothing until **Load and run**. While the loaded program and the shown one are the same, the power flow, the values and the timers are drawn live.
- **Scan cycle.** Hold the time and go on network by network. The Scan cycle tab shows the terminals next to the process image, so it is visible that an output changes only at the end of the scan.
- **Messages.** Missing operands, wrong data types, coils written twice, overlapping addresses, edge bits used twice and similar mistakes, each with a link to the place.
- **Machines.** A garage door, a mixing tank, a pick and place arm and a station with two pumps. They are wired to the controller, move with its outputs and answer with their sensors. A program with a mistake can break them, and the page says why. Each has faults to switch on, such as a stuck sensor or a tripped motor protection.
- **Watch table and forcing.** Values from anywhere in the controller, changed once with **Modify**, or an input or output terminal held at a value with **Force**.
- **Trace.** Up to 16 signals, one sample per scan, with a trigger. Click two moments to measure the time between them, or save the record as a table.
- **Exercises.** 13 tasks from a light with two switches to a complete pick and place sequence. **Check** tries the program out in several situations, says what went wrong and when, and shows that moment in the trace. Hints come one at a time, and there is a solution for each.
- **Guide.** Press `F1` or **Guide**. How the page and the controller work, every instruction with a small network and its timing picture, and seven common patterns such as start and stop, interlocking and a sequence of steps. Each example opens as a project, and an instruction can be inserted into the open program.
- **Seven examples.** Motor starter, star-delta starter, flashing light, car park counter, analog level control, first fault alarm, startup block with a function.

## A first program

1. Press **New**.
2. Press `C`, type `Start` and press Enter. The new tag gets the next free input.
3. Press `T`, type `3s`, press Enter.
4. Press `O`, type `Lamp`, press Enter.
5. Press **Load and run** and close the switch of `Start` on the right. The lamp comes on after three seconds.

## An exercise

1. Open the **Exercises** tab below the program and choose one, for example Garage door.
2. Read the task and draw the program. **Load and run** tries it on the machine at the right.
3. Press **Check**. For each check that fails there is a reason, a list of what was done, and the record in the trace.

The checks run on a controller and a machine of their own, much faster than real time, so nothing on the page is disturbed. They only look at the terminals. Any program that does what the task says passes, however it is written. A program that passes has been tried in these situations and no others.

## Instructions

| Group | Instructions |
| --- | --- |
| Bit logic | contacts NO and NC, NOT, coil, negated coil, set, reset, SR, RS, edges of a bit (P, N), edges of the power (P_TRIG, N_TRIG) |
| Timers | TON, TOF, TP, TONR |
| Counters | CTU, CTD, CTUD |
| Compare | the six comparisons, IN_RANGE |
| Move and math | MOVE, ADD, SUB, MUL, DIV, MOD, NORM_X, SCALE_X |
| Program | CALL of a function |

Data types: Bool, Byte, Word, DWord, Int, DInt, Real, Time. The controller has 14 digital inputs, 10 digital outputs, two analog inputs and one analog output.

## What was checked

- 304 tests cover the controller, the machines, the exercises, the guide, the editing commands and the built page.
- The solution of every exercise passes its own checks, typical wrong programs fail with the right reason, and every machine can be broken in the ways it says.
- All guide pages, examples, machines and exercises were opened in Chromium, light and dark, wide and narrow.
- It was not compared with TIA Portal, PLCSIM or a real controller, and not tried in Firefox, Safari or on a phone. [PROGRESS.md](PROGRESS.md) has the full list.

## Limits

This is a simulator for learning. It does not replace TIA Portal or work with a real controller, and it cannot open or write TIA Portal projects. The names, menus and shortcuts here are its own. The machines are simple models with invented times and sizes.

Not included: data blocks, function blocks written by the user, function parameters, structured text, interrupts, hardware configuration and communication. The cycle time is a fixed setting, while a real controller needs as long as the program takes. Behaviour that could not be confirmed is listed in [docs/scan-engine.md](docs/scan-engine.md).

Do not use it to decide whether a program is safe for a real machine.

## Files

| Path | Contents |
| --- | --- |
| `plc-simulator.html` | The finished page |
| `src/core/` | Controller, compiler, instructions, machines, trace, exercises, examples, networks of the guide. No page code |
| `src/app/` | Editor and page |
| `tests/` | Tests for the engine, the machines, the exercises, the guide, the editing commands and the built page |
| `PROGRESS.md` | What was checked, and what was not |
| `tools/build.mjs` | Puts everything into the one HTML file |

Working on it needs Node 22 or later: `npm install`, `npm test`, `npm run build`.

The project is kept in the browser between visits. **Save** writes it to a file, **Open** reads it back.
