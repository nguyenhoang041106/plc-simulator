# How the simulated controller works

The rules below follow the Siemens documentation for the S7-1200, unless the last section says otherwise.

## One scan

1. The input terminals are copied to the process image of the inputs.
2. The system and clock bytes are written, if they are switched on.
3. OB1 runs, network by network from the top. Within a network the power flows from left to right and each branch runs from top to bottom.
4. The process image of the outputs is copied to the output terminals.
5. The simulated clock moves on by the cycle time.

An input that changes during a scan is therefore seen in the next one, and an output that is written twice shows only the last value.

## Operating states

- **STOP.** No scans. The output terminals are off. Memory keeps its values.
- **STOP to RUN.** Memory outside the retentive range, timers, counters and the process images are cleared. OB100 runs once, then the scans begin.
- **Clear memory.** Clears the retentive range too and leaves the controller in STOP.
- **Load.** Only possible in STOP. The page stops the controller, loads and starts it again.

## Timers

- A timer is brought up to date when its box runs or when the program reads `Name.Q` or `Name.ET`. Between two updates nothing changes.
- `ET` stops at `PT`. A new `PT` counts from the next start.
- **TON:** `Q` comes on `PT` after the input. The input going off clears it.
- **TOF:** `Q` is on with the input and stays on for `PT` after it.
- **TP:** one pulse of length `PT`. A further edge during the pulse has no effect.
- **TONR:** adds up the time over several periods until `R`.

## Counters

- They count rising edges of the inputs, not scans.
- The value stops at the limits of Int, 32767 and -32768.
- `R` has priority over `LD`, and both have priority over counting.
- If both inputs of a CTUD rise in the same scan, the value stays.

## Edges

P and N compare a bit with its value from the previous scan, kept in an edge memory bit. That bit must be used by one instruction only. The compiler warns otherwise.

## Numbers

- Arithmetic that leaves the range of the data type wraps around, and `ENO` is off.
- Real values are rounded to 32 bits.
- NORM_X and SCALE_X do not limit the value to the range. `MIN` must be smaller than `MAX`.

## Forcing

- Only terminals can be forced: digital and analog inputs and outputs.
- A forced input is read as the forced value at the start of every scan, whatever the terminal has.
- A forced output gets the forced value at the end of every scan. The process image keeps what the program wrote.
- A force stays when another program is loaded, and until it is removed. The controller shows how many there are.
- Modify is different: it writes a value once, and the program may write over it in the next scan. Inputs cannot be modified, because they are read again in every scan.

## Trace

One sample is taken after each scan, so shorter changes are not seen. The time of a sample is the start of its scan. With a trigger, a fifth of the record lies before it.

## Machines

After each scan the machine moves on by one cycle time with the outputs as they are at the terminals, and sets its sensors for the next scan. While the controller is in STOP its outputs are off and the machine goes on moving by itself, for example water keeps flowing into the pump pit. The machine reads and drives the terminals, so a forced sensor hides what the machine really does.

## Exercises

A check runs the compiled program on a fresh controller with a fresh machine. Cycle times below 10 ms are checked at 10 ms, and above 50 ms no check is possible. The checks press buttons, move switches, set analog values, switch on faults and compare the output terminals with what the task says. A few tenths of a second are left as tolerance where a time is asked for.

## Not confirmed

- **Order of the first two steps.** Some Siemens texts describe the cycle as starting with writing the outputs. Seen from the program the two are the same. The simulator writes them at the end, because this is easier to follow.
- **Division by zero.** DIV and MOD of whole numbers give 0 here and switch `ENO` off.
- **Clock bits.** The periods are the documented ones. Whether a bit starts its period with on or off was not checked.
- **Forced outputs in STOP.** The simulator keeps all outputs off in STOP, also forced ones.

Nothing here has been compared with a real controller or with PLCSIM.
