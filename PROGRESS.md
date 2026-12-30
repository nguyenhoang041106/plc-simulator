# Progress

| Batch | Contents | State |
| --- | --- | --- |
| 1 | Scan engine with tests, ladder editor, controller panel, tag table, messages, single steps, seven examples | Done |
| 2 | Machines to control, watch table with forcing, signal trace, exercises that are checked | Done |
| 3 | Guide, polish, final review, version 1.0.0 | Done |

## Checked in batch 1

- The tests cover the engine, the editing commands and the built page.
- The page was used in Chromium with a mouse and a keyboard, in a wide and a narrow window, light and dark.
- 36 runs of 900 random actions each ended without an error.

## Checked in batch 2

- 249 tests in all. The solution of every exercise passes its checks, typical wrong programs fail with the right reason, and every machine can be broken in the ways it says.
- The machines, the watch table, forcing, the trace and the exercises were used in Chromium, light and dark, wide and narrow.
- 40 runs of 300 random actions each, now also on the machines, the trace and the exercises, ended without an error.

## Checked in batch 3

- 304 tests in all. Every network in the guide runs on the engine, and its timing picture is recorded from that run.
- The whole code was read once more. Three faults were found and fixed: two timers with one name after duplicating a network, uses that followed the wrong one of two tags with the same name, and a record that went on after its signals were gone.
- All 47 guide pages, the examples, the machines, the watch table, the trace and the exercises were opened in Chromium, light and dark, wide and narrow.
- 40 runs of 300 random actions each, now also in the guide, ended without an error. They ran in a simulated page without layout.
- No second person has reviewed the code.

## Open

- Not tried in Firefox, Safari or on a phone. The narrow view was only checked by resizing the window.
- The exercises were tried with their own solutions and with deliberate mistakes, not yet by a learner. The same goes for the guide.
- Not compared with TIA Portal, PLCSIM or a real controller.
- The points under "Not confirmed" in docs/scan-engine.md.

## Ideas for later

- Function blocks and data blocks.
- Function parameters.
