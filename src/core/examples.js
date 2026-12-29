// The projects behind "Examples". Each one shows a piece of everyday practice
// and says in its description what to try.

import { newFc, newProject, newStartup } from './program.js';
import { network, or, out } from './rungs.js';

const BUTTON = { mode: 'button', nc: false };
const BREAK = { mode: 'button', nc: true };
const SWITCH = { mode: 'switch', nc: false };
const CLOSED = { mode: 'switch', nc: true };

function project(name, about, io, tags, networks) {
  const p = newProject(name);
  p.about = about;
  p.io = io;
  p.tags = tags.map(([tagName, address, type, comment = '']) => ({ name: tagName, address, type, comment }));
  p.blocks[0].networks = networks.map(([title, comment, rung]) => network(rung, title, comment));
  return p;
}

export const EXAMPLES = [
  {
    id: 'motor',
    title: 'Motor with start and stop',
    text: 'Seal-in circuit, break contact for stop, overload relay',
    make: () => project('Motor with start and stop',
      'Start holds itself through the contact of the motor. Stop and the overload relay are break contacts: they give 1 at rest, so a broken wire stops the motor too.\n\nTry this:\n1. Press Start, then Stop.\n2. While the motor runs, open the overload relay and close it again. The motor stays off.\n3. Press Start and Stop together. Stop wins. Which contact decides that?',
      { '0.0': BUTTON, '0.1': BREAK, '0.2': CLOSED },
      [['Start', '%I0.0', 'Bool', 'Push button, make contact'], ['Stop', '%I0.1', 'Bool', 'Push button, break contact: 1 at rest'], ['Overload OK', '%I0.2', 'Bool', 'Overload relay, 1 while in order'], ['Motor', '%Q0.0', 'Bool', 'Contactor K1'], ['Lamp ready', '%Q0.1', 'Bool', ''], ['Lamp fault', '%Q0.2', 'Bool', '']],
      [
        ['Motor contactor', 'The contact Motor in the lower branch keeps the rung alive after Start is released.', [or([['NO', 'Start']], [['NO', 'Motor']]), ['NO', 'Stop'], ['NO', 'Overload OK'], ['COIL', 'Motor']]],
        ['Lamps', '', [out([['NC', 'Motor'], ['NO', 'Stop'], ['NO', 'Overload OK'], ['COIL', 'Lamp ready']], [['NC', 'Overload OK'], ['COIL', 'Lamp fault']])]],
      ]),
  },
  {
    id: 'star-delta',
    title: 'Star-delta starter',
    text: 'Two timers in a row, interlocked contactors',
    make: () => project('Star-delta starter',
      'The motor starts in star for 5 seconds. Then both contactors are off for 60 ms, so the star contactor can open before the delta contactor closes. Each contactor also locks out the other one.\n\nTry this:\n1. Press Start and watch the timer in network 2.\n2. Set the speed to 0.1x or step through single scans to see the pause.\n3. Change the time on Star time while the program is running and load it.',
      { '0.0': BUTTON, '0.1': BREAK, '0.2': CLOSED },
      [['Start', '%I0.0', 'Bool'], ['Stop', '%I0.1', 'Bool', 'Break contact'], ['Overload OK', '%I0.2', 'Bool', '1 while in order'], ['K1 main', '%Q0.0', 'Bool'], ['K2 star', '%Q0.1', 'Bool'], ['K3 delta', '%Q0.2', 'Bool'], ['Star over', '%M10.0', 'Bool'], ['Pause over', '%M10.1', 'Bool']],
      [
        ['Main contactor', '', [or([['NO', 'Start']], [['NO', 'K1 main']]), ['NO', 'Stop'], ['NO', 'Overload OK'], ['COIL', 'K1 main']]],
        ['Star time', '', [['NO', 'K1 main'], ['TON', { instance: 'Star time', PT: 'T#5s' }], ['COIL', 'Star over']]],
        ['Pause between star and delta', '', [['NO', 'Star over'], ['TON', { instance: 'Pause', PT: 'T#60ms' }], ['COIL', 'Pause over']]],
        ['Star and delta contactors', 'K2 and K3 must never be closed together. That would be a short circuit.', [['NO', 'K1 main'], out([['NC', 'Star over'], ['NC', 'K3 delta'], ['COIL', 'K2 star']], [['NO', 'Pause over'], ['NC', 'K2 star'], ['COIL', 'K3 delta']])]],
      ]),
  },
  {
    id: 'flasher',
    title: 'Flashing light',
    text: 'Two timers that restart each other, and the ready-made clock bits',
    make: () => project('Flashing light',
      'Two timers start each other: 700 ms on, 300 ms off. The second lamp needs no timer at all, because the controller provides clock bits in %MB0.\n\nTry this:\n1. Close the switch and compare both lamps.\n2. In network 1 replace the contact Off over by Off time.Q, load the program and watch. The timer now loses its own end, because reading Off time.Q already updates the timer. This is a known trap, and a bit behind the output avoids it.',
      { '0.0': SWITCH },
      [['Switch', '%I0.0', 'Bool'], ['Lamp', '%Q0.0', 'Bool'], ['Clock lamp', '%Q0.1', 'Bool'], ['Clock 1 Hz', '%M0.5', 'Bool', 'Written by the controller'], ['On over', '%M10.0', 'Bool'], ['Off over', '%M10.1', 'Bool']],
      [
        ['On time', '', [['NO', 'Switch'], ['NC', 'Off over'], ['TON', { instance: 'On time', PT: 'T#700ms' }], ['COIL', 'On over']]],
        ['Off time', '', [['NO', 'On over'], ['TON', { instance: 'Off time', PT: 'T#300ms' }], ['COIL', 'Off over']]],
        ['Lamp', '', [['NO', 'Switch'], ['NC', 'On over'], ['COIL', 'Lamp']]],
        ['The same with a clock bit', '', [['NO', 'Switch'], ['NO', 'Clock 1 Hz'], ['COIL', 'Clock lamp']]],
      ]),
  },
  {
    id: 'car-park',
    title: 'Car park with 5 places',
    text: 'Up and down counter, comparison, arithmetic',
    make: () => project('Car park with 5 places',
      'A light barrier at the entrance and one at the exit count the cars. A comparison keeps the count from going below zero.\n\nTry this:\n1. Press Car in five times. The sign changes to full.\n2. Press Car out more often than cars are inside.\n3. Press both together. The count stays.\n4. Stop and start the controller. The count is gone, because the counter is not retentive.',
      { '0.0': BUTTON, '0.1': BUTTON, '0.2': BUTTON },
      [['Car in', '%I0.0', 'Bool'], ['Car out', '%I0.1', 'Bool'], ['Reset', '%I0.2', 'Bool'], ['Sign free', '%Q0.0', 'Bool'], ['Sign full', '%Q0.1', 'Bool'], ['Leaving', '%M10.0', 'Bool'], ['Cars', '%MW20', 'Int'], ['Free places', '%MW22', 'Int']],
      [
        ['Only count out while cars are inside', '', [['NO', 'Car out'], ['CMP', { op: '>', IN1: 'Cars', IN2: '0' }], ['COIL', 'Leaving']]],
        ['Count the cars', '', [['NO', 'Car in'], ['CTUD', { instance: 'Car counter', CD: 'Leaving', R: 'Reset', PV: '5', CV: 'Cars' }], ['COIL', 'Sign full']]],
        ['Free places and sign', '', [out([['SUB', { IN1: '5', IN2: 'Cars', OUT: 'Free places' }]], [['NC', 'Sign full'], ['COIL', 'Sign free']])]],
      ]),
  },
  {
    id: 'level',
    title: 'Level control with an analog sensor',
    text: 'NORM_X and SCALE_X, two switching points, delayed alarm',
    make: () => project('Level control with an analog sensor',
      'The sensor gives 0 to 27648 on %IW64. NORM_X and SCALE_X turn that into 0 to 100 percent. The pump starts below 20 percent and stops above 80, so it does not chatter around one value.\n\nTry this:\n1. Close Automatic and move the slider of %IW64.\n2. Keep the level above 95 for less than 2 seconds, then for longer. Only the second gives an alarm.\n3. Look at the numbers on the pins of both boxes.',
      { '0.0': SWITCH },
      [['Automatic', '%I0.0', 'Bool'], ['Sensor', '%IW64', 'Int', '0 to 27648'], ['Pump', '%Q0.0', 'Bool'], ['Alarm high', '%Q0.1', 'Bool'], ['Display', '%QW80', 'Int', 'Analog output, 0 to 27648'], ['Share', '%MD20', 'Real', '0.0 to 1.0'], ['Level', '%MD24', 'Real', 'Percent']],
      [
        ['Scale the sensor', '', [['NORM_X', { dataType: 'Int', MIN: '0', VALUE: 'Sensor', MAX: '27648', OUT: 'Share' }], ['SCALE_X', { dataType: 'Real', MIN: '0.0', VALUE: 'Share', MAX: '100.0', OUT: 'Level' }]]],
        ['Pump with two switching points', 'Start below 20, hold until 80.', [['NO', 'Automatic'], or([['CMP', { op: '<', dataType: 'Real', IN1: 'Level', IN2: '20.0' }]], [['NO', 'Pump']]), ['CMP', { op: '<', dataType: 'Real', IN1: 'Level', IN2: '80.0' }], ['COIL', 'Pump']]],
        ['Alarm after 2 seconds', '', [['CMP', { op: '>', dataType: 'Real', IN1: 'Level', IN2: '95.0' }], ['TON', { instance: 'Alarm delay', PT: 'T#2s' }], ['COIL', 'Alarm high']]],
        ['Pass the level on as an analog value', '', [['SCALE_X', { dataType: 'Int', MIN: '0', VALUE: 'Share', MAX: '27648', OUT: 'Display' }]]],
      ]),
  },
  {
    id: 'alarm',
    title: 'First fault alarm',
    text: 'Which of two faults came first? Edges, set and reset',
    make: () => project('First fault alarm',
      'When one fault causes the next, the operator needs to know which came first. The first fault blinks, a later one is lit steadily. The horn sounds until somebody acknowledges.\n\nTry this:\n1. Open Pressure OK, then Cooling OK. The pressure lamp blinks.\n2. Press Acknowledge while the faults are still there. The horn stops, the lamps stay.\n3. Close both switches again. The lamps go out, because they were acknowledged.',
      { '0.0': CLOSED, '0.1': CLOSED, '0.2': BUTTON },
      [['Cooling OK', '%I0.0', 'Bool', '1 while in order'], ['Pressure OK', '%I0.1', 'Bool', '1 while in order'], ['Acknowledge', '%I0.2', 'Bool'], ['Lamp cooling', '%Q0.0', 'Bool'], ['Lamp pressure', '%Q0.1', 'Bool'], ['Horn', '%Q0.2', 'Bool'], ['Clock 1 Hz', '%M0.5', 'Bool'], ['Cooling stored', '%M10.0', 'Bool'], ['Pressure stored', '%M10.1', 'Bool'], ['Cooling first', '%M10.2', 'Bool'], ['Pressure first', '%M10.3', 'Bool'], ['Cooling edge', '%M11.0', 'Bool'], ['Pressure edge', '%M11.1', 'Bool'], ['New fault', '%M10.4', 'Bool']],
      [
        ['Which fault is the first?', 'Runs before the faults are stored, so "nothing stored yet" is still true for the first one.', [out([['NC', 'Cooling OK'], ['NC', 'Cooling stored'], ['NC', 'Pressure stored'], ['S', 'Cooling first']], [['NC', 'Pressure OK'], ['NC', 'Cooling stored'], ['NC', 'Pressure stored'], ['NC', 'Cooling first'], ['S', 'Pressure first']])]],
        ['New faults start the horn', '', [or([['N', { operand: 'Cooling OK', edge: 'Cooling edge' }]], [['N', { operand: 'Pressure OK', edge: 'Pressure edge' }]]), ['COIL', 'New fault'], ['S', 'Horn']]],
        ['Store the faults', '', [out([['NC', 'Cooling OK'], ['S', 'Cooling stored']], [['NC', 'Pressure OK'], ['S', 'Pressure stored']])]],
        ['Acknowledge', '', [['NO', 'Acknowledge'], ['NC', 'New fault'], out([['R', 'Horn']], [['R', 'Cooling first']], [['R', 'Pressure first']])]],
        ['Forget a fault that is over and acknowledged', '', [['NC', 'Horn'], out([['NO', 'Cooling OK'], ['R', 'Cooling stored']], [['NO', 'Pressure OK'], ['R', 'Pressure stored']])]],
        ['Lamps', '', [out([['NO', 'Cooling stored'], or([['NC', 'Cooling first']], [['NO', 'Clock 1 Hz']]), ['COIL', 'Lamp cooling']], [['NO', 'Pressure stored'], or([['NC', 'Pressure first']], [['NO', 'Clock 1 Hz']]), ['COIL', 'Lamp pressure']])]],
      ]),
  },
  {
    id: 'blocks',
    title: 'Startup block and function',
    text: 'OB100 sets a start value, FC1 runs only when called',
    make: () => {
      const p = project('Startup block and function',
        'OB100 runs once when the controller starts and sets the target. OB1 calls the function FC1 only while Counting on is closed. The first network is the usual way to switch a light on and off with one button.\n\nTry this:\n1. Press Light several times.\n2. Close Counting on and press Part five times. Batch full lights up.\n3. Open Counting on and look at the lamp. It stays on, because nobody writes it any more.',
        { '0.0': BUTTON, '0.1': SWITCH, '0.2': BUTTON },
        [['Light button', '%I0.0', 'Bool'], ['Counting on', '%I0.1', 'Bool'], ['Part', '%I0.2', 'Bool'], ['Light', '%Q0.0', 'Bool'], ['Batch full', '%Q0.1', 'Bool'], ['Button edge', '%M10.0', 'Bool'], ['Pressed', '%M10.1', 'Bool'], ['Target', '%MW20', 'Int'], ['Parts', '%MW22', 'Int']],
        [
          ['One scan per press', '', [['P', { operand: 'Light button', edge: 'Button edge' }], ['COIL', 'Pressed']]],
          ['One button for on and off', 'On if it was off and the button was pressed, or if it was on and nothing was pressed.', [or([['NO', 'Pressed'], ['NC', 'Light']], [['NC', 'Pressed'], ['NO', 'Light']]), ['COIL', 'Light']]],
          ['Count only on demand', '', [['NO', 'Counting on'], ['CALL', { fc: 'FC1' }]]],
        ]);
      newStartup(p).networks = [network([['MOVE', { IN: '5', OUT: 'Target' }]], 'Start value')];
      const fc = newFc(p);
      fc.name = 'Count parts';
      fc.networks = [
        network([['NO', 'Part'], ['CTU', { instance: 'Part counter', PV: 'Target', CV: 'Parts' }], ['COIL', 'Batch full']], 'Count parts up to the target'),
      ];
      return p;
    },
  },
];
