# PLC ladder simulator

A ladder logic editor with a simulated controller, in one HTML file. It works offline and needs no installation. The controller is modelled on the Siemens S7-1200: tags with data types, a process image, IEC timers and counters, OB1, a startup block and functions.

Open `plc-simulator.html` with a double-click. It starts with a running motor starter.

## What it does

- **Editor.** Place instructions with a click, by dragging or from the keyboard. Parallel branches, output branches, several networks, copy and paste, undo. Tags can be defined while typing an operand.
- **Controller.** Edits do nothing until **Load and run**. While the loaded program and the shown one are the same, the power flow, the values and the timers are drawn live.
- **Scan cycle.** Hold the time and go on network by network. The Scan cycle tab shows the terminals next to the process image, so it is visible that an output changes only at the end of the scan.
- **Messages.** Missing operands, wrong data types, coils written twice, overlapping addresses, edge bits used twice and similar mistakes, each with a link to the place.
- **Seven examples.** Motor starter, star-delta starter, flashing light, car park counter, analog level control, first fault alarm, startup block with a function.

## A first program

1. Press **New**.
2. Press `C`, type `Start` and press Enter. The new tag gets the next free input.
3. Press `T`, type `3s`, press Enter.
4. Press `O`, type `Lamp`, press Enter.
5. Press **Load and run** and close the switch of `Start` on the right. The lamp comes on after three seconds.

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

## Limits

This is a simulator for learning. It does not replace TIA Portal or work with a real controller, and it cannot open or write TIA Portal projects. The names, menus and shortcuts here are its own.

Not included: data blocks, function blocks written by the user, function parameters, structured text, interrupts, hardware configuration and communication. The cycle time is a fixed setting, while a real controller needs as long as the program takes. Behaviour that could not be confirmed is listed in [docs/scan-engine.md](docs/scan-engine.md).

Do not use it to decide whether a program is safe for a real machine.

## Files

| Path | Contents |
| --- | --- |
| `plc-simulator.html` | The finished page |
| `src/core/` | Controller, compiler, instructions, examples. No page code |
| `src/app/` | Editor and page |
| `tests/` | Tests for the engine, the editing commands and the built page |
| `tools/build.mjs` | Puts everything into the one HTML file |

Working on it needs Node 22 or later: `npm install`, `npm test`, `npm run build`.

The project is kept in the browser between visits. **Save** writes it to a file, **Open** reads it back.
