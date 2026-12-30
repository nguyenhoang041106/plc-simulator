// The exercises: a task, hints, the checks that are run on the test bench, and
// one possible solution.

import { MACHINES } from './machines.js';
import { newProject } from './program.js';
import { network, or, out } from './rungs.js';
import { useMachine } from './wiring.js';

const BUTTON = { mode: 'button', nc: false };
const BREAK = { mode: 'button', nc: true };
const SWITCH = { mode: 'switch', nc: false };
const CLOSED = { mode: 'switch', nc: true };
const io = (address, name, comment = '', wire = undefined) => ({ address, name, comment, type: address.includes('W') ? 'Int' : 'Bool', wire });
const cmp = (op, IN1, IN2) => ['CMP', { op, IN1, IN2 }];
const degrees = (t) => Math.round((t * 27648) / 100);
const LIST = [];
const add = (exercise) => LIST.push(exercise);

add({
  id: 'stairs',
  title: 'One light, two switches',
  level: 1,
  task: 'A light on a staircase has one switch at the bottom and one at the top. Each switch must be able to change the light at any time.',
  points: ['Both switches open: the light is off.', 'Whenever one of the switches is moved, the light changes.'],
  io: [io('%I0.0', 'Switch bottom', '', SWITCH), io('%I0.1', 'Switch top', '', SWITCH), io('%Q0.0', 'Light')],
  hints: ['Write down all four combinations of the two switches and what the light does in each.', 'The light is on in two of the four. Each of them is one path with two contacts.', 'The paths are parallel: bottom closed and top open, or bottom open and top closed.'],
  checks: [
    { text: 'Off while both switches are open', run: (b) => b.stays('Light', false, 0.5, 'while both switches are open') },
    { text: 'The lower switch alone', run: (b) => { b.switch('Switch bottom', true); b.is('Light', true, 'after the lower switch was closed'); b.switch('Switch bottom', false); b.is('Light', false, 'after the lower switch was opened again'); } },
    { text: 'The upper switch alone', run: (b) => { b.switch('Switch top', true); b.is('Light', true, 'after the upper switch was closed'); b.switch('Switch top', false); b.is('Light', false, 'after the upper switch was opened again'); } },
    { text: 'On at the bottom, off at the top', run: (b) => { b.switch('Switch bottom', true); b.wait(0.5); b.switch('Switch top', true); b.is('Light', false, 'after the second switch was moved'); b.wait(0.5); b.switch('Switch bottom', false); b.is('Light', true, 'after the lower switch was moved again'); } },
  ],
  solution: { networks: [['Light', [or([['NO', 'Switch bottom'], ['NC', 'Switch top']], [['NC', 'Switch bottom'], ['NO', 'Switch top']]), ['COIL', 'Light']]]] },
});

add({
  id: 'start-stop',
  title: 'Start and stop a motor',
  level: 1,
  task: 'A fan motor is started and stopped with two push buttons. The stop button and the overload relay are break contacts: their inputs are 1 as long as all is well.',
  points: ['A short press on Start switches the motor on, and it stays on.', 'Stop switches it off. If Start and Stop are pressed together, the motor is off.', 'If the overload relay opens, the motor stops. It must not start again by itself when the relay closes.', 'If the wire to the stop button breaks, the motor stops.'],
  io: [io('%I0.0', 'Start', 'Push button, make contact', BUTTON), io('%I0.1', 'Stop', 'Push button, break contact: 1 at rest', BREAK), io('%I0.2', 'Overload OK', 'Overload relay, 1 while in order', CLOSED), io('%Q0.0', 'Motor', 'Contactor')],
  hints: ['The motor has to remember that it was started. Its own output can do that.', 'Put a contact of Motor parallel to Start. Everything that must stop the motor comes after both, in series.', 'Stop gives 1 at rest. Which contact lets the power through while its operand is 1?'],
  checks: [
    { text: 'Start switches on, and the motor stays on', run: (b) => { b.stays('Motor', false, 0.3, 'before anybody pressed Start'); b.press('Start'); b.stays('Motor', true, 2, 'after Start was released'); } },
    { text: 'Stop switches off', run: (b) => { b.press('Start'); b.wait(0.5); b.press('Stop'); b.stays('Motor', false, 1, 'after Stop was pressed'); } },
    { text: 'Stop is stronger than Start', run: (b) => { b.hold('Start', 'Stop'); b.stays('Motor', false, 0.5, 'while both buttons are pressed'); } },
    { text: 'Overload stops the motor for good', run: (b) => { b.press('Start'); b.switch('Overload OK', false); b.stays('Motor', false, 0.5, 'after the overload relay opened'); b.switch('Overload OK', true); b.stays('Motor', false, 1, 'until somebody presses Start again'); b.press('Start'); b.is('Motor', true, 'after a new start'); } },
    { text: 'A broken wire at Stop is safe', run: (b) => { b.press('Start'); b.cut('Stop'); b.stays('Motor', false, 0.5, 'after the wire broke'); b.press('Start'); b.stays('Motor', false, 0.5, 'as long as the wire is broken'); } },
  ],
  solution: { networks: [['Motor', [or([['NO', 'Start']], [['NO', 'Motor']]), ['NO', 'Stop'], ['NO', 'Overload OK'], ['COIL', 'Motor']]]] },
});

add({
  id: 'stair-timer',
  title: 'Staircase light with a timer',
  level: 1,
  task: 'Push buttons on two floors switch on the light in a staircase. It goes off by itself.',
  points: ['A press on either button switches the light on at once.', 'It goes off 10 seconds after the last button was released.', 'A press while the light is on starts the 10 seconds anew.'],
  io: [io('%I0.0', 'Button ground floor', '', BUTTON), io('%I0.1', 'Button first floor', '', BUTTON), io('%Q0.0', 'Light')],
  hints: ['Compare the three timers TON, TOF and TP. Which one starts its time when the signal goes away?', 'TOF switches on at once and off after its time. One network is enough.'],
  checks: [
    { text: 'The light goes on at once', run: (b) => { b.stays('Light', false, 0.3, 'before a button is pressed'); b.hold('Button ground floor'); b.is('Light', true, 'as soon as the button is pressed'); } },
    { text: 'It goes off after 10 seconds', run: (b) => { b.press('Button first floor'); b.stays('Light', true, 9.7, 'for 10 seconds after the button was released'); b.wait(0.6); b.is('Light', false, '10 seconds after the button was released'); } },
    { text: 'A second press starts the time anew', run: (b) => { b.press('Button ground floor'); b.wait(6); b.press('Button first floor'); b.stays('Light', true, 9.7, 'for 10 seconds after the second press'); b.wait(0.6); b.is('Light', false, '10 seconds after the second press'); } },
    { text: 'The light stays while a button is held', run: (b) => { b.hold('Button ground floor'); b.stays('Light', true, 14, 'while the button is held'); b.release('Button ground floor'); b.stays('Light', true, 9.7, 'for 10 seconds after the button was released'); } },
  ],
  solution: { networks: [['Light', [or([['NO', 'Button ground floor']], [['NO', 'Button first floor']]), ['TOF', { instance: 'Light time', PT: 'T#10s' }], ['COIL', 'Light']]]] },
});

add({
  id: 'fan-repair',
  title: 'Find the faults: fan control',
  level: 1,
  task: 'This program came from a colleague and does not work. The fan does not run by hand, and it stops too early. Find out why and repair it. Load it first and watch it, the program is already there.',
  points: ['The fan runs while the switch By hand is closed.', 'It also runs while Too warm is 1, and for 5 seconds after that.', 'The lamp is on whenever the fan runs.'],
  io: [io('%I0.0', 'By hand', '', SWITCH), io('%I0.1', 'Too warm', 'Thermostat, 1 while it is too warm', SWITCH), io('%Q0.0', 'Fan'), io('%Q0.1', 'Lamp')],
  extra: [['Warm', '%M10.0', 'Bool']],
  networks: [
    ['By hand', [['NO', 'By hand'], ['COIL', 'Fan']]],
    ['Run on for 5 seconds', [['NO', 'Too warm'], ['TON', { instance: 'Run on', PT: 'T#5s' }], ['COIL', 'Warm']]],
    ['Automatic', [['NO', 'Warm'], ['COIL', 'Fan']]],
    ['Lamp', [['NO', 'Fan'], ['COIL', 'Lamp']]],
  ],
  hints: ['Look at Messages. One of the warnings tells you about the first fault.', 'Two networks write the same output, so only the last one counts. Bring both conditions into one network.', 'The timer waits 5 seconds before it switches on. It should switch on at once and wait before it switches off.'],
  checks: [
    { text: 'By hand', run: (b) => { b.switch('By hand', true); b.stays('Fan', true, 1, 'while By hand is closed'); b.is('Lamp', true, 'while the fan runs'); b.switch('By hand', false); b.wait(0.1); b.is('Fan', false, 'after By hand was opened'); b.is('Lamp', false, 'while the fan stands still'); } },
    { text: 'Too warm', run: (b) => { b.switch('Too warm', true); b.stays('Fan', true, 3, 'while it is too warm'); b.is('Lamp', true, 'while the fan runs'); } },
    { text: 'Running on for 5 seconds', run: (b) => { b.switch('Too warm', true); b.wait(8); b.switch('Too warm', false); b.stays('Fan', true, 4.7, 'for 5 seconds after it was too warm'); b.wait(0.6); b.is('Fan', false, '5 seconds after it was too warm'); } },
    { text: 'By hand and too warm together', run: (b) => { b.switch('By hand', true); b.switch('Too warm', true); b.wait(1); b.switch('By hand', false); b.stays('Fan', true, 1, 'because it is still too warm'); } },
  ],
  solution: { tags: [['Warm', '%M10.0', 'Bool']], networks: [
    ['Run on for 5 seconds', [['NO', 'Too warm'], ['TOF', { instance: 'Run on', PT: 'T#5s' }], ['COIL', 'Warm']]],
    ['Fan', [or([['NO', 'By hand']], [['NO', 'Warm']]), ['COIL', 'Fan']]],
    ['Lamp', [['NO', 'Fan'], ['COIL', 'Lamp']]],
  ] },
});

const parts = (b, n) => { for (let i = 0; i < n; i++) { b.hold('Part sensor'); b.wait(0.4); b.release('Part sensor'); b.wait(0.4); } };
add({
  id: 'count',
  title: 'Six parts in a box',
  level: 2,
  task: 'A belt drops parts into a box. A sensor sees each part. When six parts are in the box, the belt stops until somebody has put down a new box and pressed the button.',
  points: ['The belt runs until six parts have been counted. Then it stops and Box full is on.', 'New box starts the belt again and the count begins at zero. That also works before the box is full.', 'A part that stays in front of the sensor is counted once.'],
  io: [io('%I0.0', 'Part sensor', '1 while a part is in front of it', BUTTON), io('%I0.1', 'New box', 'Push button', BUTTON), io('%Q0.0', 'Belt'), io('%Q0.1', 'Box full', 'Lamp')],
  hints: ['The counter CTU counts the change from 0 to 1 at its input, so a part that stays is counted once.', 'The output of the counter is on from the count PV upward. Which input takes it back to zero?', 'The belt runs as long as the box is not full.'],
  checks: [
    { text: 'The belt runs and stops after the sixth part', run: (b) => { b.stays('Belt', true, 0.5, 'at the beginning'); parts(b, 5); b.is('Belt', true, 'after five parts'); b.is('Box full', false, 'after five parts'); parts(b, 1); b.is('Belt', false, 'after six parts'); b.is('Box full', true, 'after six parts'); } },
    { text: 'A new box starts everything again', run: (b) => { parts(b, 6); b.press('New box'); b.is('Belt', true, 'after New box was pressed'); b.is('Box full', false, 'after New box was pressed'); parts(b, 5); b.is('Belt', true, 'after five parts in the second box'); parts(b, 1); b.is('Belt', false, 'after six parts in the second box'); } },
    { text: 'New box before the box is full', run: (b) => { parts(b, 3); b.press('New box'); parts(b, 5); b.is('Belt', true, 'after five parts, because the count began again'); parts(b, 1); b.is('Belt', false, 'after the sixth part'); } },
    { text: 'A part that stays is counted once', run: (b) => { b.hold('Part sensor'); b.wait(10); b.is('Belt', true, 'while one part stands in front of the sensor'); b.release('Part sensor'); parts(b, 4); b.is('Belt', true, 'after five parts'); parts(b, 1); b.is('Belt', false, 'after six parts'); } },
  ],
  solution: { networks: [['Count the parts', [['NO', 'Part sensor'], ['CTU', { instance: 'Parts', R: 'New box', PV: '6' }], ['COIL', 'Box full']]], ['Belt', [['NC', 'Box full'], ['COIL', 'Belt']]]] },
});

add({
  id: 'reversing',
  title: 'Motor with two directions',
  level: 2,
  task: 'A motor drives a carriage to the left or to the right through two contactors. If both are on together, there is a short circuit.',
  points: ['A press on Left or Right starts that direction, and the motor keeps running. Stop ends it.', 'While the motor runs, the other direction button has no effect.', 'After the motor was switched off, neither direction can be started for 1 second, because the motor needs time to come to rest.', 'The two contactors are never on together, whatever is pressed.'],
  io: [io('%I0.0', 'Left', 'Push button, make contact', BUTTON), io('%I0.1', 'Right', 'Push button, make contact', BUTTON), io('%I0.2', 'Stop', 'Push button, break contact: 1 at rest', BREAK), io('%Q0.0', 'Motor left', 'Contactor'), io('%Q0.1', 'Motor right', 'Contactor')],
  hints: ['Begin with two seal-in circuits, one for each direction, and give each a normally closed contact of the other contactor.', 'For the second of rest use a TOF that is started by either contactor. Its output stays on for 1 second after the motor went off.', 'The rest only blocks the start. Put its contact into the path of the button, not into the path that keeps the motor running.'],
  checks: [
    { text: 'Each direction starts, holds and stops', run: (b) => { for (const way of ['left', 'right']) { const button = way === 'left' ? 'Left' : 'Right'; b.press(button); b.stays(`Motor ${way}`, true, 1, `after ${button} was released`); b.press('Stop'); b.is(`Motor ${way}`, false, 'after Stop was pressed'); b.wait(2); } } },
    { text: 'The other button has no effect', run: (b) => { b.press('Left'); b.hold('Right'); b.wait(0.5); b.is('Motor left', true, 'although Right is pressed'); b.is('Motor right', false, 'while the motor runs to the left'); b.release('Right'); b.press('Stop'); b.wait(2); b.press('Right'); b.hold('Left'); b.wait(0.5); b.is('Motor right', true, 'although Left is pressed'); b.is('Motor left', false, 'while the motor runs to the right'); } },
    { text: 'Never both together', run: (b) => { b.hold('Left', 'Right'); for (let i = 0; i < 300; i++) { b.expect(!(b.on('Motor left') && b.on('Motor right')), 'Both contactors are on together.'); b.scan(); } } },
    { text: 'One second of rest', run: (b) => { b.press('Left'); b.wait(1); b.press('Stop', 0.1); b.press('Right'); b.stays('Motor right', false, 0.5, 'in the first second after the motor went off'); b.wait(1.5); b.press('Stop', 0.1); b.wait(1.5); b.press('Right'); b.is('Motor right', true, 'after the motor had time to come to rest'); } },
    { text: 'The same direction also waits', run: (b) => { b.press('Right'); b.wait(1); b.press('Stop', 0.1); b.press('Right'); b.stays('Motor right', false, 0.5, 'in the first second after the motor went off'); } },
  ],
  solution: { tags: [['Rest', '%M10.0', 'Bool', '1 while the motor runs and 1 second longer']], networks: [
    ['Motor to the left', [or([['NO', 'Left'], ['NC', 'Rest']], [['NO', 'Motor left']]), ['NO', 'Stop'], ['NC', 'Motor right'], ['COIL', 'Motor left']]],
    ['Motor to the right', [or([['NO', 'Right'], ['NC', 'Rest']], [['NO', 'Motor right']]), ['NO', 'Stop'], ['NC', 'Motor left'], ['COIL', 'Motor right']]],
    ['Time to come to rest', [or([['NO', 'Motor left']], [['NO', 'Motor right']]), ['TOF', { instance: 'Rest time', PT: 'T#1s' }], ['COIL', 'Rest']]],
  ] },
});

add({
  id: 'fault-lamp',
  title: 'Fault lamp with acknowledgement',
  level: 2,
  task: 'A lamp on a control cabinet reports a fault. It must not be possible to miss a fault, even if it was there for a moment only. Nearly every plant has lamps like this one.',
  points: ['A new fault makes the lamp flash, about once per second.', 'After Acknowledge the lamp is on without flashing, as long as the fault is there.', 'Once the fault is gone and acknowledged, the lamp is off.', 'If the fault goes away before anybody acknowledged it, the lamp goes on flashing until somebody does.'],
  io: [io('%I0.0', 'Fault', '1 while there is a fault', SWITCH), io('%I0.1', 'Acknowledge', 'Push button', BUTTON), io('%Q0.0', 'Fault lamp')],
  hints: ['You need one bit that says: there is a fault that nobody has acknowledged yet.', 'Set that bit when Fault changes from 0 to 1, and reset it with Acknowledge.', 'The lamp has two paths. One flashes while the bit is set. The other is steady, for a fault that has been acknowledged.', 'The controller has ready-made clock bits: %M0.5 changes with 1 Hz.'],
  checks: [
    { text: 'A new fault flashes', run: (b) => { b.stays('Fault lamp', false, 2, 'while there is no fault'); b.switch('Fault', true); const n = b.flashes('Fault lamp', 6); b.expect(n >= 4 && n <= 9, `The lamp switched on ${n} times in 6 seconds. It should flash about once per second.`); } },
    { text: 'Acknowledged faults are steady', run: (b) => { b.switch('Fault', true); b.wait(2.3); b.press('Acknowledge'); b.wait(0.1); b.stays('Fault lamp', true, 3, 'without flashing after the fault was acknowledged'); b.switch('Fault', false); b.wait(0.1); b.stays('Fault lamp', false, 2, 'after the acknowledged fault is gone'); } },
    { text: 'A short fault is not missed', run: (b) => { b.switch('Fault', true); b.wait(0.3); b.switch('Fault', false); const n = b.flashes('Fault lamp', 6); b.expect(n >= 4 && n <= 9, `The fault was over before anybody acknowledged it, and then the lamp switched on ${n} times in 6 seconds. It should go on flashing.`); b.press('Acknowledge'); b.wait(0.1); b.stays('Fault lamp', false, 2, 'after the fault is gone and acknowledged'); } },
    { text: 'The next fault flashes again', run: (b) => { b.switch('Fault', true); b.wait(1); b.press('Acknowledge'); b.wait(1); b.switch('Fault', false); b.wait(1); b.switch('Fault', true); const n = b.flashes('Fault lamp', 6); b.expect(n >= 4 && n <= 9, `At the second fault the lamp switched on ${n} times in 6 seconds. It should flash about once per second.`); } },
  ],
  solution: { tags: [['Not acknowledged', '%M10.0', 'Bool'], ['Fault before', '%M10.1', 'Bool', 'Edge memory bit'], ['Clock 1 Hz', '%M0.5', 'Bool', 'Written by the controller']], networks: [
    ['Remember a new fault', [['P', { operand: 'Fault', edge: 'Fault before' }], ['S', 'Not acknowledged']]],
    ['Acknowledge', [['NO', 'Acknowledge'], ['R', 'Not acknowledged']]],
    ['Lamp', [or([['NO', 'Not acknowledged'], ['NO', 'Clock 1 Hz']], [['NC', 'Not acknowledged'], ['NO', 'Fault']]), ['COIL', 'Fault lamp']]],
  ] },
});

add({
  id: 'thermostat',
  title: 'Temperature with an analog sensor',
  level: 2,
  task: 'A sensor on %IW64 gives 0 to 27648 for 0 to 100 degrees. A heater keeps a cabinet warm, and a lamp warns when it gets too hot.',
  points: ['The heater goes on below 40 degrees and off above 60 degrees. In between it keeps its state.', 'The alarm comes when the temperature has been above 80 degrees for 3 seconds without a break.', 'The alarm goes off by itself when the temperature is below 80 degrees again.'],
  io: [io('%IW64', 'Sensor', '0 to 27648 for 0 to 100 degrees'), io('%Q0.0', 'Heater'), io('%Q0.1', 'Alarm', 'Lamp')],
  hints: ['NORM_X and SCALE_X turn 0 to 27648 into 0.0 to 100.0. You can also convert the limits by hand: 40 degrees are 11059.', 'Below 40 degrees the heater starts. How does it remember that it was on until 60 degrees are reached?', 'The heater is on if it is below 40, or if it was on already, and in both cases only while it is below 60.', 'A TON gives its output only after its input was on for the whole time.'],
  checks: [
    { text: 'On below 40 degrees, off above 60', run: (b) => { b.analog('Sensor', degrees(20), '20 degrees'); b.wait(0.1); b.is('Heater', true, 'at 20 degrees'); b.analog('Sensor', degrees(65), '65 degrees'); b.wait(0.1); b.is('Heater', false, 'at 65 degrees'); } },
    { text: 'In between it keeps its state', run: (b) => { b.analog('Sensor', degrees(30), '30 degrees'); b.wait(0.1); b.analog('Sensor', degrees(50), '50 degrees, coming from below'); b.wait(0.1); b.is('Heater', true, 'at 50 degrees, because 60 were not reached yet'); b.analog('Sensor', degrees(58), '58 degrees'); b.wait(0.1); b.is('Heater', true, 'at 58 degrees, because 60 were not reached yet'); b.analog('Sensor', degrees(62), '62 degrees'); b.wait(0.1); b.analog('Sensor', degrees(50), '50 degrees, coming from above'); b.wait(0.1); b.is('Heater', false, 'at 50 degrees, because it was above 60 before'); b.analog('Sensor', degrees(42), '42 degrees'); b.wait(0.1); b.is('Heater', false, 'at 42 degrees, because it was above 60 before'); b.analog('Sensor', degrees(38), '38 degrees'); b.wait(0.1); b.is('Heater', true, 'at 38 degrees'); } },
    { text: 'Alarm after 3 seconds above 80 degrees', run: (b) => { b.analog('Sensor', degrees(70), '70 degrees'); b.stays('Alarm', false, 4, 'at 70 degrees'); b.analog('Sensor', degrees(85), '85 degrees'); b.stays('Alarm', false, 2.7, 'in the first 3 seconds above 80 degrees'); b.wait(0.6); b.is('Alarm', true, 'after 3 seconds above 80 degrees'); b.analog('Sensor', degrees(75), '75 degrees'); b.wait(0.1); b.is('Alarm', false, 'below 80 degrees'); } },
    { text: 'Short peaks give no alarm', run: (b) => { for (let i = 0; i < 4; i++) { b.analog('Sensor', degrees(85), '85 degrees'); b.stays('Alarm', false, 2, 'during a peak of 2 seconds'); b.analog('Sensor', degrees(70), '70 degrees'); b.stays('Alarm', false, 0.5, 'between two peaks'); } } },
  ],
  solution: { tags: [['Share', '%MD20', 'Real', '0.0 to 1.0'], ['Temperature', '%MD24', 'Real', 'Degrees']], networks: [
    ['Scale the sensor', [['NORM_X', { dataType: 'Int', MIN: '0', VALUE: 'Sensor', MAX: '27648', OUT: 'Share' }], ['SCALE_X', { dataType: 'Real', MIN: '0.0', VALUE: 'Share', MAX: '100.0', OUT: 'Temperature' }]]],
    ['Heater', [or([['CMP', { op: '<', dataType: 'Real', IN1: 'Temperature', IN2: '40.0' }]], [['NO', 'Heater']]), ['CMP', { op: '<', dataType: 'Real', IN1: 'Temperature', IN2: '60.0' }], ['COIL', 'Heater']]],
    ['Alarm', [['CMP', { op: '>', dataType: 'Real', IN1: 'Temperature', IN2: '80.0' }], ['TON', { instance: 'Alarm delay', PT: 'T#3s' }], ['COIL', 'Alarm']]],
  ] },
});

const opened = (b) => { b.press('Open button'); b.becomes('Door is open', true, 8, 'after the time the door needs'); b.wait(1); };
const doorBasics = [
  { text: 'Opens after a short press and stops at the end', run: (b) => { b.press('Open button'); b.is('Motor up', true, 'after Open button was released'); b.becomes('Door is open', true, 8, 'after the time the door needs'); b.wait(0.2); b.is('Motor up', false, 'when the door is open'); b.wait(3); } },
  { text: 'Closes after a short press and stops at the end', run: (b) => { opened(b); b.press('Close button'); b.is('Motor down', true, 'after Close button was released'); b.becomes('Door is closed', true, 8, 'after the time the door needs'); b.wait(0.2); b.is('Motor down', false, 'when the door is closed'); b.wait(3); } },
  { text: 'Stop holds the door where it is', run: (b) => { b.press('Open button'); b.wait(2); b.press('Stop button'); b.stays('Motor up', false, 1, 'after Stop button was pressed'); b.press('Close button'); b.is('Motor down', true, 'after Close button was pressed'); b.wait(1); b.cut('Stop button'); b.stays('Motor down', false, 1, 'after the wire of the stop button broke'); } },
  { text: 'No short circuit, whatever is pressed', run: (b) => { b.press('Open button'); b.wait(1); b.press('Close button'); b.wait(1); b.press('Open button'); b.wait(1); b.press('Stop button'); b.wait(1); b.hold('Open button', 'Close button'); b.wait(2); b.release('Open button', 'Close button'); b.wait(8); } },
];
const LIGHT = { text: 'The light warns while the door moves', run: (b) => { b.stays('Warning light', false, 0.5, 'while the door stands still'); b.press('Open button'); b.wait(0.1); b.stays('Warning light', true, 3, 'while the door moves'); b.press('Stop button'); b.wait(0.1); b.is('Warning light', false, 'after the door was stopped'); b.press('Close button'); b.wait(0.1); b.stays('Warning light', true, 1, 'while the door closes'); } };
const upNetwork = ['Open', [or([['NO', 'Open button']], [['NO', 'Motor up']]), ['NO', 'Stop button'], ['NC', 'Door is open'], ['NC', 'Motor down'], ['COIL', 'Motor up']]];

add({
  id: 'door',
  title: 'Garage door',
  level: 2,
  machine: 'door',
  task: 'Bring the garage door to life. It has a button for each direction, a stop button and a limit switch at each end.',
  points: ['A short press on a direction button moves the door all the way. The motor goes off at the limit switch.', 'Stop holds the door where it is. The stop button is a break contact.', 'Both contactors are never on together.', 'The warning light is on while the door moves.'],
  hints: ['The two directions are two seal-in circuits. Each ends at its own limit switch.', 'Each direction needs a normally closed contact of the other contactor.', 'Try it on the machine first. If something breaks, it says why.'],
  checks: [...doorBasics, LIGHT],
  solution: { networks: [
    upNetwork,
    ['Close', [or([['NO', 'Close button']], [['NO', 'Motor down']]), ['NO', 'Stop button'], ['NC', 'Door is closed'], ['NC', 'Motor up'], ['COIL', 'Motor down']]],
    ['Warning light', [or([['NO', 'Motor up']], [['NO', 'Motor down']]), ['COIL', 'Warning light']]],
  ] },
});

add({
  id: 'door-beam',
  title: 'Garage door that spares the car',
  level: 3,
  machine: 'door',
  task: 'Now the light barrier comes in. Beam free is 1 while nothing stands in the doorway, and 0 if something is there or the wire is broken.',
  points: ['The door still opens, closes and stops as before.', 'If the beam is interrupted while the door closes, the door stops closing and opens all the way by itself.', 'While the beam is interrupted, the door does not start to close. Opening always works.', 'A press on Stop while the door opens again still stops it.'],
  hints: ['Beam free goes in series into the path that closes the door.', 'The door has to open again after the beam stopped it. In the scan where the beam goes away, Motor down is still 1, if you ask before you write it.', 'Put the network for opening first. There, Motor down and Beam at 0 is one more way to start. Is the interlock with Motor down still right then?', 'A bit helps: set Go back when the beam is interrupted while Motor down is on, and let it start the opening one scan later.'],
  checks: [
    ...doorBasics,
    { text: 'The car is spared and the door opens again', run: (b) => { opened(b); b.press('Close button'); b.wait(1.2); b.control('car', true, 'A car drives into the doorway'); b.wait(0.1); b.is('Motor down', false, 'after the beam was interrupted'); b.becomes('Motor up', true, 1.5, 'shortly after the beam was interrupted'); b.becomes('Door is open', true, 4, 'after the door went back'); b.wait(3); b.is('Motor up', false, 'when the door is open again'); } },
    { text: 'A short interruption is enough', run: (b) => { opened(b); b.press('Close button'); b.wait(1.2); b.control('car', true, 'Something passes through the beam'); b.wait(0.1); b.control('car', false, 'The beam is free again'); b.becomes('Motor up', true, 1.5, 'although the beam is free again'); b.becomes('Door is open', true, 4, 'after the door went back'); } },
    { text: 'No closing while the beam is interrupted', run: (b) => { opened(b); b.control('car', true, 'A car stands in the doorway'); b.press('Close button'); b.stays('Motor down', false, 2, 'while the beam is interrupted'); b.control('car', false, 'The car is gone'); b.stays('Motor down', false, 1, 'until somebody presses Close button again'); b.press('Close button'); b.is('Motor down', true, 'because the beam is free'); } },
    { text: 'A broken sensor wire is safe', run: (b) => { b.fault('beam'); b.press('Open button'); b.becomes('Door is open', true, 8, 'because opening always works'); b.wait(1); b.press('Close button'); b.stays('Motor down', false, 1, 'while the wire of the light barrier is broken'); } },
    { text: 'Stop also ends the way back', run: (b) => { opened(b); b.press('Close button'); b.wait(1.9); b.control('car', true, 'A car drives into the doorway'); b.becomes('Motor up', true, 1.5, 'shortly after the beam was interrupted'); b.wait(0.3); b.press('Stop button'); b.stays('Motor up', false, 1, 'after Stop button was pressed'); } },
  ],
  solution: { tags: [['Go back', '%M10.0', 'Bool', 'The beam was interrupted while the door closed']], networks: [
    ['The beam was interrupted while closing', [['NO', 'Motor down'], ['NC', 'Beam free'], ['S', 'Go back']]],
    ['The way back is over', [or([['NO', 'Door is open']], [['NC', 'Stop button']]), ['R', 'Go back']]],
    ['Open', [or([['NO', 'Open button']], [['NO', 'Motor up']], [['NO', 'Go back']]), ['NO', 'Stop button'], ['NC', 'Door is open'], ['NC', 'Motor down'], ['COIL', 'Motor up']]],
    ['Close', [or([['NO', 'Close button']], [['NO', 'Motor down']]), ['NO', 'Stop button'], ['NO', 'Beam free'], ['NC', 'Door is closed'], ['NC', 'Motor up'], ['NC', 'Go back'], ['COIL', 'Motor down']]],
    ['Warning light', [or([['NO', 'Motor up']], [['NO', 'Motor down']]), ['COIL', 'Warning light']]],
  ] },
});

const batch = (b, n) => {
  b.until(() => b.plant.state.batches.length >= n, 90, 'After 90 seconds the tank should have been filled and drained until nothing is left.');
  const { volume, a, temperature, mixed } = b.plant.state.batches[n - 1];
  b.expect(volume >= 88, `The tank held only ${Math.round(volume)} percent when it was drained. It should be filled up to Level high.`);
  b.expect(a >= 0.5 && a <= 0.62, `Liquid A made up ${Math.round(a * 100)} percent of the mixture. It should be about 55: A up to Level middle, then B up to Level high.`);
  b.expect(mixed >= 0.95, `The liquid was only ${Math.round(mixed * 100)} percent mixed. Stir for 6 seconds.`);
  b.expect(temperature >= 58 && temperature <= 75, `The liquid was drained at ${Math.round(temperature)} degrees. It should have about 60.`);
};
const mixerOff = (b, when) => { for (const name of ['Valve A', 'Valve B', 'Stirrer', 'Heater', 'Drain valve']) b.is(name, false, when); };
const step = (n, name) => [`Step ${name}`, `%M10.${n}`, 'Bool'];
add({
  id: 'mixer',
  title: 'A batch in the mixing tank',
  level: 3,
  machine: 'mixer',
  task: 'One press on Start makes one batch, step by step. Such a chain of steps is how most machines are programmed.',
  points: ['Start: liquid A runs in up to Level middle, then liquid B up to Level high.', 'Then the stirrer runs for at least 6 seconds, and the heater brings the liquid to 60 degrees. It must not become hotter than 75.', 'When both are done, the tank is drained completely. After that a new batch can be started.', 'Start has no effect while a batch is running.', 'Stop switches everything off at once, and it stays off until Start is pressed.'],
  hints: ['Give each step a bit of its own: Fill A, Fill B, Stir and heat, Drain. Exactly one is on at a time.', 'Each change is one network: the step is on and its end is reached, then set the next step and reset this one.', 'The outputs come at the end, one network for each, and only ask which step is on.', '60 degrees are 16589 at the temperature input. Heat while the step is on and the value is below that.', 'The tank is empty a little after Level low goes to 0. A TON of 1 second does it.'],
  checks: [
    { text: 'One batch as ordered', run: (b) => { b.wait(1); b.press('Start button'); batch(b, 1); b.wait(1.5); mixerOff(b, 'after the batch'); b.wait(5); mixerOff(b, 'until Start is pressed again'); } },
    { text: 'Two batches, one after the other', run: (b) => { b.press('Start button'); batch(b, 1); b.wait(2); b.press('Start button'); batch(b, 2); } },
    { text: 'Start in between changes nothing', run: (b) => { b.press('Start button'); for (let i = 0; i < 8; i++) { b.wait(3); if (!b.plant.state.batches.length) b.press('Start button'); } batch(b, 1); } },
    { text: 'Stop switches everything off', run: (b) => { for (const seconds of [3, 7, 13]) { b.press('Start button'); b.wait(seconds); b.press('Stop button'); b.wait(0.1); mixerOff(b, 'after Stop button was pressed'); b.wait(3); mixerOff(b, 'until Start is pressed again'); } } },
  ],
  solution: { tags: [step(0, 'fill A'), step(1, 'fill B'), step(2, 'stir and heat'), step(3, 'drain'), ['Stirred', '%M10.4', 'Bool'], ['Empty', '%M10.5', 'Bool']], networks: [
    ['Start a batch', [['NO', 'Start button'], ['NC', 'Step fill A'], ['NC', 'Step fill B'], ['NC', 'Step stir and heat'], ['NC', 'Step drain'], ['S', 'Step fill A']]],
    ['A is in, now B', [['NO', 'Step fill A'], ['NO', 'Level middle'], out([['S', 'Step fill B']], [['R', 'Step fill A']])]],
    ['Full, now stir and heat', [['NO', 'Step fill B'], ['NO', 'Level high'], out([['S', 'Step stir and heat']], [['R', 'Step fill B']])]],
    ['Stirring time', [['NO', 'Step stir and heat'], ['TON', { instance: 'Stirring time', PT: 'T#6s' }], ['COIL', 'Stirred']]],
    ['Mixed and warm, now drain', [['NO', 'Step stir and heat'], ['NO', 'Stirred'], cmp('>=', 'Temperature', '16589'), out([['S', 'Step drain']], [['R', 'Step stir and heat']])]],
    ['Empty 1 second after Level low is gone', [['NO', 'Step drain'], ['NC', 'Level low'], ['TON', { instance: 'Rest runs out', PT: 'T#1s' }], ['COIL', 'Empty']]],
    ['The batch is finished', [['NO', 'Empty'], ['R', 'Step drain']]],
    ['Stop ends every step', [['NC', 'Stop button'], out([['R', 'Step fill A']], [['R', 'Step fill B']], [['R', 'Step stir and heat']], [['R', 'Step drain']])]],
    ['Valves', [out([['NO', 'Step fill A'], ['COIL', 'Valve A']], [['NO', 'Step fill B'], ['COIL', 'Valve B']], [['NO', 'Step drain'], ['COIL', 'Drain valve']])]],
    ['Stirrer and heater', [['NO', 'Step stir and heat'], out([['COIL', 'Stirrer']], [cmp('<', 'Temperature', '16589'), ['COIL', 'Heater']])]],
  ] },
});

add({
  id: 'pumps',
  title: 'Two pumps that take turns',
  level: 3,
  machine: 'pumps',
  task: 'A pit fills with water. Two pumps empty it and share the work, so that both wear alike. Every waterworks has this.',
  points: ['With Automatic closed, one pump starts at Level start and runs until the water is below Level stop.', 'The next time it is the other pump\'s turn.', 'If the water reaches Level both, both pumps run until the water is below Level stop.', 'If the motor protection of a pump has tripped, the other one takes over at once.', 'The alarm lamp is on while Level alarm is reached or a motor protection has tripped.', 'Without Automatic both pumps are off.'],
  hints: ['First make a bit Pump now: on at Level start, held until Level stop is gone. This is the heater with two switching points again.', 'Make a second bit of the same kind for both pumps.', 'A third bit says whose turn it is. It changes over once, each time Pump now goes from 1 to 0.', 'A bit changes over if it is 1 and there is no edge, or if it is 0 and there is one.', 'Each pump has its own list of reasons to run: it is its turn, both are needed, or the other one has tripped.'],
  checks: [
    { text: 'Starts at Level start, stops below Level stop', run: (b) => { b.switch('Automatic', true); b.until(() => b.on('Level start'), 20, 'The water did not rise. No pump should run yet.'); b.wait(0.2); b.expect(b.on('Pump 1') !== b.on('Pump 2'), 'Exactly one pump should run at Level start.'); b.until(() => !b.on('Level stop'), 60, 'The pump should run until the water is below Level stop.'); b.wait(0.2); b.expect(!b.on('Pump 1') && !b.on('Pump 2'), 'Both pumps should be off below Level stop.'); } },
    { text: 'The pumps take turns', run: (b) => { b.switch('Automatic', true); b.wait(150); const [one, two] = b.plant.state.starts; b.expect(one + two >= 3, 'The pumps started too rarely.'); b.expect(Math.abs(one - two) <= 1, `Pump 1 started ${one} times and pump 2 ${two} times. They should take turns.`); } },
    { text: 'Both pumps at high water', run: (b) => { b.control('inflow', 100, 'Heavy rain: the inflow goes to 100 percent'); b.switch('Automatic', true); b.until(() => b.on('Level both'), 60, 'The water did not reach Level both.'); b.wait(0.2); b.expect(b.on('Pump 1') && b.on('Pump 2'), 'Both pumps should run at Level both.'); b.wait(3); b.expect(b.on('Pump 1') && b.on('Pump 2'), 'Both pumps should run on until the water is below Level stop.'); b.wait(60); } },
    { text: 'A tripped pump is replaced', run: (b) => { b.fault('trip1'); b.switch('Automatic', true); for (let i = 0; i < 100; i++) { b.wait(1); b.expect(!b.on('Level both'), 'Pump 2 should do the work alone while pump 1 has tripped.'); } b.expect(b.plant.state.starts[1] >= 2, 'Pump 2 should do the work alone while pump 1 has tripped.'); } },
    { text: 'It is replaced at once, also while it runs', run: (b) => { b.switch('Automatic', true); b.until(() => b.on('Pump 1') || b.on('Pump 2'), 30, 'A pump should run at Level start.'); b.wait(1); const first = b.on('Pump 1') ? 1 : 2; b.fault(`trip${first}`); b.wait(0.2); b.is(`Pump ${3 - first}`, true, 'after the other one tripped'); } },
    { text: 'Alarm lamp', run: (b) => { b.stays('Alarm lamp', false, 1, 'while all is well'); b.fault('trip2'); b.wait(0.1); b.is('Alarm lamp', true, 'after a motor protection tripped'); b.fault('trip2', false); b.wait(0.1); b.is('Alarm lamp', false, 'after the motor protection was reset'); b.control('inflow', 100, 'Heavy rain: the inflow goes to 100 percent'); b.until(() => b.on('Level alarm'), 60, 'The water did not reach Level alarm, although Automatic is open.'); b.wait(0.1); b.is('Alarm lamp', true, 'at Level alarm'); } },
    { text: 'Without Automatic both are off', run: (b) => { b.switch('Automatic', true); b.until(() => b.on('Pump 1') || b.on('Pump 2'), 30, 'A pump should run at Level start.'); b.switch('Automatic', false); b.wait(0.1); b.expect(!b.on('Pump 1') && !b.on('Pump 2'), 'Both pumps should be off after Automatic was opened.'); } },
  ],
  solution: { tags: [['Pump now', '%M10.0', 'Bool'], ['Pump with both', '%M10.1', 'Bool'], ['Turn of pump 2', '%M10.2', 'Bool'], ['Finished', '%M10.3', 'Bool', '1 for one scan'], ['Pumped before', '%M10.4', 'Bool', 'Edge memory bit']], networks: [
    ['Water to pump', [or([['NO', 'Level start']], [['NO', 'Pump now']]), ['NO', 'Level stop'], ['NO', 'Automatic'], ['COIL', 'Pump now']]],
    ['Both are needed', [or([['NO', 'Level both']], [['NO', 'Pump with both']]), ['NO', 'Level stop'], ['NO', 'Automatic'], ['COIL', 'Pump with both']]],
    ['Pumping has just ended', [['N', { operand: 'Pump now', edge: 'Pumped before' }], ['COIL', 'Finished']]],
    ['Whose turn it is', [or([['NO', 'Turn of pump 2'], ['NC', 'Finished']], [['NC', 'Turn of pump 2'], ['NO', 'Finished']]), ['COIL', 'Turn of pump 2']]],
    ['Pump 1', [['NO', 'Pump now'], or([['NC', 'Turn of pump 2']], [['NO', 'Pump with both']], [['NC', 'Pump 2 OK']]), ['NO', 'Pump 1 OK'], ['COIL', 'Pump 1']]],
    ['Pump 2', [['NO', 'Pump now'], or([['NO', 'Turn of pump 2']], [['NO', 'Pump with both']], [['NC', 'Pump 1 OK']]), ['NO', 'Pump 2 OK'], ['COIL', 'Pump 2']]],
    ['Alarm lamp', [or([['NO', 'Level alarm']], [['NC', 'Pump 1 OK']], [['NC', 'Pump 2 OK']]), ['COIL', 'Alarm lamp']]],
  ] },
});

const armAtRest = (b) => !b.on('Swing to belt') && !b.on('Lower arm') && !b.on('Vacuum') && b.on('Arm at chute') && b.on('Arm is up');
add({
  id: 'picker',
  title: 'Pick and place',
  level: 3,
  machine: 'picker',
  task: 'The arm fetches parts from the chute and puts them on the belt. This is the longest chain of steps here, and the order matters.',
  points: ['After Start the arm works part after part. The running lamp is on.', 'One round: wait for a part, go down, switch on the vacuum, wait until the part is gripped, go up, swing to the belt, wait until the belt is free, go down, let go, go up, swing back.', 'After Stop the arm finishes the round it is in and then rests: up, over the chute, everything off, and the running lamp too.', 'The arm works well enough if it brings four parts in 40 seconds.'],
  hints: ['Give each step a bit. The step that moves the arm down over the chute goes on when a part is waiting and the machine is running.', 'Wait for the limit switch before the next step begins. Never swing before Arm is up.', 'The outputs are on in several steps: the vacuum from gripping until the part is on the belt, the swing from the lift until the arm is up again at the belt.', 'Stop only takes back the running bit. The chain ends by itself, because its first step asks for that bit.'],
  checks: [
    { text: 'Four parts in 40 seconds', run: (b) => { b.press('Start button'); b.wait(39.7); const { done } = b.plant.state; b.expect(done >= 4, `Only ${done} parts were put on the belt in 40 seconds.`); } },
    { text: 'Nothing moves before Start', run: (b) => { b.wait(4); b.expect(armAtRest(b), 'The arm should stand still until Start is pressed.'); b.is('Running lamp', false, 'before Start is pressed'); b.press('Start button'); b.wait(0.1); b.is('Running lamp', true, 'after Start was pressed'); } },
    { text: 'It waits for a part', run: (b) => { b.control('feed', false, 'No more parts come by themselves'); b.press('Start button'); b.stays('Lower arm', false, 6, 'while no part is waiting'); b.control('part', true, 'A part is put into the chute'); b.until(() => b.plant.state.done === 1, 12, 'The part should be on the belt after 12 seconds.'); } },
    ...[4, 6.5].map((seconds, i) => ({ text: i ? 'Stop in a later step of the round' : 'Stop finishes the round', run: (b) => { b.press('Start button'); b.wait(seconds); b.press('Stop button'); b.wait(12); b.expect(armAtRest(b), 'The arm should rest over the chute, up and with everything off, after the round is finished.'); b.is('Running lamp', false, 'after the arm has come to rest'); const { done } = b.plant.state; b.wait(5); b.expect(armAtRest(b) && b.plant.state.done === done, 'The arm should stay at rest until Start is pressed again.'); b.press('Start button'); b.until(() => b.plant.state.done > done, 15, 'After a new start the arm should bring the next part.'); } })),
  ],
  solution: { tags: [['Running', '%M10.0', 'Bool'], ['Step down for part', '%M10.1', 'Bool'], ['Step grip', '%M10.2', 'Bool'], ['Step lift', '%M10.3', 'Bool'], ['Step swing', '%M10.4', 'Bool'], ['Step down at belt', '%M10.5', 'Bool'], ['Step let go', '%M10.6', 'Bool'], ['Step up at belt', '%M10.7', 'Bool'], ['Step back', '%M11.0', 'Bool'], ['Busy', '%M11.1', 'Bool', 'A round is under way']], networks: [
    ['Running', [or([['NO', 'Start button']], [['NO', 'Running']]), ['NO', 'Stop button'], ['COIL', 'Running']]],
    ['A round is under way', [or(...['down for part', 'grip', 'lift', 'swing', 'down at belt', 'let go', 'up at belt', 'back'].map((s) => [['NO', `Step ${s}`]])), ['COIL', 'Busy']]],
    ['A part is waiting: go down', [['NO', 'Running'], ['NC', 'Busy'], ['NO', 'Part waiting'], ['NO', 'Arm at chute'], ['NO', 'Arm is up'], ['S', 'Step down for part']]],
    ['Down: grip', [['NO', 'Step down for part'], ['NO', 'Arm is down'], out([['S', 'Step grip']], [['R', 'Step down for part']])]],
    ['Gripped: lift', [['NO', 'Step grip'], ['NO', 'Part gripped'], out([['S', 'Step lift']], [['R', 'Step grip']])]],
    ['Up: swing', [['NO', 'Step lift'], ['NO', 'Arm is up'], out([['S', 'Step swing']], [['R', 'Step lift']])]],
    ['At the belt and the belt is free: go down', [['NO', 'Step swing'], ['NO', 'Arm at belt'], ['NO', 'Belt free'], out([['S', 'Step down at belt']], [['R', 'Step swing']])]],
    ['Down: let go', [['NO', 'Step down at belt'], ['NO', 'Arm is down'], out([['S', 'Step let go']], [['R', 'Step down at belt']])]],
    ['Released: go up', [['NO', 'Step let go'], ['NC', 'Part gripped'], out([['S', 'Step up at belt']], [['R', 'Step let go']])]],
    ['Up: swing back', [['NO', 'Step up at belt'], ['NO', 'Arm is up'], out([['S', 'Step back']], [['R', 'Step up at belt']])]],
    ['Back over the chute', [['NO', 'Step back'], ['NO', 'Arm at chute'], ['R', 'Step back']]],
    ['Lower arm', [or(...['down for part', 'grip', 'down at belt', 'let go'].map((s) => [['NO', `Step ${s}`]])), ['COIL', 'Lower arm']]],
    ['Vacuum', [or(...['grip', 'lift', 'swing', 'down at belt'].map((s) => [['NO', `Step ${s}`]])), ['COIL', 'Vacuum']]],
    ['Swing to belt', [or(...['swing', 'down at belt', 'let go', 'up at belt'].map((s) => [['NO', `Step ${s}`]])), ['COIL', 'Swing to belt']]],
    ['Running lamp', [or([['NO', 'Running']], [['NO', 'Busy']]), ['COIL', 'Running lamp']]],
  ] },
});

for (const e of LIST) if (e.machine) e.io = MACHINES.find((m) => m.id === e.machine).io;
export const LEVELS = { 1: 'First steps', 2: 'Everyday practice', 3: 'Whole machines' };
export const EXERCISES = LIST;
export const findExercise = (id) => LIST.find((e) => e.id === id);

const write = (list) => list.map(([title, rung]) => network(structuredClone(rung), title));
const asTag = ([name, address, type, comment = '']) => ({ name, address, type, comment });

export function exerciseProject(e) {
  const p = newProject(e.title);
  p.exercise = e.id;
  if (e.machine) useMachine(p, e.machine);
  else {
    p.tags = e.io.map(({ name, address, type, comment }) => ({ name, address, type, comment }));
    p.io = Object.fromEntries(e.io.filter((i) => i.wire).map((i) => [i.address.slice(2), { ...i.wire }]));
  }
  if (e.extra) p.tags.push(...e.extra.map(asTag));
  if (e.networks) p.blocks[0].networks = write(e.networks);
  return p;
}

// Puts the solution in the place of the program.
export function putSolution(project, e) {
  const fresh = exerciseProject(e);
  project.tags = [...e.io.map(({ name, address, type, comment }) => ({ name, address, type, comment })), ...(e.solution.tags ?? []).map(asTag)];
  project.io = fresh.io;
  project.machine = fresh.machine;
  project.blocks = [{ ...fresh.blocks[0], id: project.blocks[0].id, networks: write(e.solution.networks) }];
}
