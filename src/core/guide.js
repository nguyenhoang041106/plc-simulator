// Small programs for the guide: one for every instruction, and patterns that
// come up again and again. Each has a script of inputs. The pictures in the
// guide are the record of a run on the simulated controller.

import { compile } from './compile.js';
import { Cpu } from './cpu.js';
import { parseAddress } from './operand.js';
import { newFc, newProject } from './program.js';
import { network, or, out } from './rungs.js';
import { Trace } from './trace.js';

const BUTTON = { mode: 'button', nc: false };
const BREAK = { mode: 'button', nc: true };
const SWITCH = { mode: 'switch', nc: false };

// ---- running a demonstration

const typeOf = (address) => (parseAddress(address).size === 'X' ? 'Bool' : 'Int');

export function demoProject(demo) {
  const p = newProject(demo.title);
  p.about = `${demo.say}\n\nFrom the guide. Operate the inputs at the right to try it.`;
  p.tags = demo.tags.map(([name, address, wire, type]) => ({ name, address, type: type ?? typeOf(address), comment: wire?.nc ? 'Break contact: 1 at rest' : '' }));
  p.io = Object.fromEntries(demo.tags.filter(([, , wire]) => wire).map(([, address, wire]) => [address.slice(2), { ...wire }]));
  p.blocks[0].networks = demo.networks.map(([title, rung, comment = '']) => network(rung, title, comment));
  if (demo.fc) {
    const fc = newFc(p);
    fc.name = demo.fc.name;
    fc.networks = demo.fc.networks.map(([title, rung]) => network(rung, title));
  }
  p.trace = { ...p.trace, signals: demo.signals ?? demo.tags.map(([name]) => name), seconds: Math.max(1, demo.seconds) };
  return p;
}

// Steps are [seconds, input, value], or [seconds, input, value, until, value]
// for an analog value that moves.
export function runDemo(demo) {
  const project = demoProject(demo);
  const { program } = compile(project);
  const scans = Math.round((demo.seconds * 1000) / project.cycleMs);
  const at = Object.fromEntries(demo.tags.map(([name, address]) => [name, parseAddress(address)]));
  const put = (cpu, name, value) => {
    const { size, byte, bit } = at[name];
    if (size === 'X') cpu.setInput(byte, bit, Boolean(value)); else cpu.setAnalog((byte - 64) / 2, value);
  };
  const start = () => {
    const cpu = new Cpu();
    cpu.download(program);
    for (const [name, , wire] of demo.tags) if (wire?.nc) put(cpu, name, 1);
    cpu.run();
    return cpu;
  };
  const scan = (cpu) => {
    const now = cpu.time / 1000;
    for (const [from, name, value, until, end] of demo.steps) {
      if (now < from) continue;
      put(cpu, name, until === undefined ? value : value + (end - value) * Math.min(1, (now - from) / (until - from)));
    }
    cpu.scan();
  };
  const cpu = start();
  const { trace } = Trace.start({ ...project.trace, seconds: demo.seconds }, project, cpu);
  for (let i = 0; i < scans; i++) { scan(cpu); trace.sample(cpu); }
  // The controller as it was after scan n, found by running up to there again.
  let last = null;
  const cpuAt = (n) => {
    if (!last || last.scanCount > n + 1) last = start();
    while (last.scanCount <= n) scan(last);
    return last;
  };
  return { project, record: trace.data(), cpuAt };
}

// ---- the scripts

const press = (name, ...times) => times.flatMap(([from, to]) => [[from, name, 1], [to, name, 0]]);
const pulses = (name, from, count, every = 0.6) => press(name, ...Array.from({ length: count }, (_, i) => [from + i * every, from + i * every + every / 2]));
const cmp = (op, IN1, IN2) => ['CMP', { op, IN1, IN2 }];
const LAMP = ['Lamp', '%Q0.0'];
const LEVEL = ['Level', '%IW64'];

const timer = (type, say, steps, more = []) => ({
  title: `${type} timer`, say, seconds: 8, steps, tags: [['Switch', '%I0.0', SWITCH], ...more, LAMP],
  networks: [['Timer', [['NO', 'Switch'], [type, { instance: 'Delay', ...(more.length ? { R: 'Reset' } : {}), PT: 'T#2s' }], ['COIL', 'Lamp']]]],
  signals: ['Switch', ...more.map(([name]) => name), 'Delay.ET', 'Lamp'],
});
const flipFlop = (type, first, say) => ({
  title: `${type} flip-flop`, say, seconds: 6, tags: [['Set', '%I0.0', SWITCH], ['Reset', '%I0.1', SWITCH], LAMP],
  networks: [['Flip-flop', [['NO', first ? 'Set' : 'Reset'], [type, first ? { operand: 'Lamp', R1: 'Reset' } : { operand: 'Lamp', S1: 'Set' }]]]],
  steps: [...press('Set', [0.5, 1], [3, 5]), ...press('Reset', [2, 2.5], [3.7, 4.4])],
});
const edgeOf = (type, say) => ({
  title: `${type} edge`, say, seconds: 0.3, tags: [['Button', '%I0.0', BUTTON], ['Pulse', '%Q0.0'], ['Edge memory', '%M10.0']], signals: ['Button', 'Edge memory', 'Pulse'],
  networks: [['Edge', [[type, { operand: 'Button', edge: 'Edge memory' }], ['COIL', 'Pulse']]]], steps: press('Button', [0.08, 0.2]),
});
const powerEdge = (type, say) => ({
  title: `${type} edge`, say, seconds: 0.3, tags: [['Key', '%I0.0', SWITCH], ['Button', '%I0.1', BUTTON], ['Pulse', '%Q0.0'], ['Edge memory', '%M10.0']], signals: ['Key', 'Button', 'Pulse'],
  networks: [['Edge', [['NO', 'Key'], ['NO', 'Button'], [type, { edge: 'Edge memory' }], ['COIL', 'Pulse']]]], steps: [...press('Key', [0.04, 0.26]), ...press('Button', [0.1, 0.2])],
});
const setAndReset = (title, say) => ({
  title, say, seconds: 5, tags: [['On button', '%I0.0', BUTTON], ['Off button', '%I0.1', BUTTON], LAMP],
  networks: [['On', [['NO', 'On button'], ['S', 'Lamp']]], ['Off', [['NO', 'Off button'], ['R', 'Lamp']]]],
  steps: [...press('On button', [0.6, 1], [3.2, 3.6]), ...press('Off button', [2.2, 2.6])],
});
const boxes = (title, say) => ({
  title, say, seconds: 7, tags: [['Part', '%I0.0', BUTTON], ['Parts', '%MW20'], ['Full boxes', '%MW22'], ['Loose parts', '%MW24']],
  networks: [
    ['Count the parts', [['NO', 'Part'], ['CTU', { instance: 'Counter', PV: '100', CV: 'Parts' }]]],
    ['Four parts fill a box', [['DIV', { IN1: 'Parts', IN2: '4', OUT: 'Full boxes' }], ['MOD', { IN1: 'Parts', IN2: '4', OUT: 'Loose parts' }]]],
  ],
  steps: pulses('Part', 0.4, 10),
});
const scaling = (title, say) => ({
  title, say, seconds: 6, tags: [LEVEL, ['Share', '%MD20', null, 'Real'], ['Percent', '%MD24', null, 'Real']],
  networks: [['Raw value to percent', [['NORM_X', { dataType: 'Int', MIN: '0', VALUE: 'Level', MAX: '27648', OUT: 'Share' }], ['SCALE_X', { dataType: 'Real', MIN: '0.0', VALUE: 'Share', MAX: '100.0', OUT: 'Percent' }]]]],
  steps: [[0.5, 'Level', 0, 3, 27648], [4, 'Level', 27648, 5, 13824]],
});

export const DEMOS = {
  NO: { title: 'Normally open contact', say: 'The lamp is on as long as the switch gives 1.', seconds: 5, tags: [['Switch', '%I0.0', SWITCH], LAMP],
    networks: [['Contact', [['NO', 'Switch'], ['COIL', 'Lamp']]]], steps: press('Switch', [1, 2.5], [3.5, 4.2]) },
  NC: { title: 'Normally closed contact', say: 'The lamp is on as long as the switch gives 0. It says nothing about how the switch is built, only about which signal passes.', seconds: 5, tags: [['Switch', '%I0.0', SWITCH], LAMP],
    networks: [['Contact', [['NC', 'Switch'], ['COIL', 'Lamp']]]], steps: press('Switch', [1, 2.5], [3.5, 4.2]) },
  NOT: { title: 'Invert the power', say: 'The lamp is on unless both switches are closed. NOT turns round what the whole rung in front of it gives, not one bit.', seconds: 6, tags: [['Switch A', '%I0.0', SWITCH], ['Switch B', '%I0.1', SWITCH], LAMP],
    networks: [['Not both', [['NO', 'Switch A'], ['NO', 'Switch B'], ['NOT'], ['COIL', 'Lamp']]]], steps: [...press('Switch A', [1, 4]), ...press('Switch B', [2, 5])] },
  P: edgeOf('P', 'However long the button is held, the pulse is 1 for one scan, here 10 ms. The edge memory follows the button one instruction later, and that difference is the edge.'),
  N: edgeOf('N', 'The pulse comes when the button is let go, again for a single scan.'),
  P_TRIG: powerEdge('P_TRIG', 'The pulse comes when the whole condition in front of the box becomes true: key and button together.'),
  N_TRIG: powerEdge('N_TRIG', 'The pulse comes when the condition in front of the box ends, no matter which of the two contacts ends it.'),
  COIL: { title: 'Output coil', say: 'The coil writes 1 or 0 in every scan. That is why a bit should have only one coil.', seconds: 6, tags: [['Button A', '%I0.0', BUTTON], ['Button B', '%I0.1', BUTTON], LAMP],
    networks: [['Either button', [or([['NO', 'Button A']], [['NO', 'Button B']]), ['COIL', 'Lamp']]]], steps: [...press('Button A', [1, 3]), ...press('Button B', [2.3, 4.5])] },
  NCOIL: { title: 'Negated output coil', say: 'The lamp shows the opposite of the rung.', seconds: 5, tags: [['Guard closed', '%I0.0', SWITCH], ['Lamp open', '%Q0.0']],
    networks: [['Lamp while the guard is open', [['NO', 'Guard closed'], ['NCOIL', 'Lamp open']]]], steps: press('Guard closed', [1, 3.5]) },
  S: setAndReset('Set', 'A short press is enough: the bit keeps its 1 until something resets it. If both buttons are pressed, the lower network wins, because it writes last.'),
  R: setAndReset('Reset', 'Reset only ever writes 0. Without power it leaves the bit alone.'),
  SR: flipFlop('SR', true, 'Compare the time in which both are on: reset wins here. This is the usual choice for motors.'),
  RS: flipFlop('RS', false, 'Compare the time in which both are on: set wins here. This is the usual choice for alarms, which must not get lost.'),

  TON: timer('TON', 'The first time the switch is on is too short, so nothing happens. The second time the lamp comes on two seconds later.', press('Switch', [0.5, 1.7], [3, 7])),
  TOF: timer('TOF', 'The lamp comes on at once and stays on for two seconds after the switch. Closing the switch again in time starts the wait over.', press('Switch', [0.5, 1.5], [2.7, 4])),
  TP: timer('TP', 'Each edge gives a pulse of two seconds, whether the switch is on for a shorter or a longer time.', press('Switch', [0.5, 1], [3.5, 7])),
  TONR: timer('TONR', 'The time adds up over both periods. The lamp stays on until the reset.', [...press('Switch', [0.5, 1.7], [3, 5]), ...press('Reset', [6, 6.4])], [['Reset', '%I0.1', BUTTON]]),

  CTU: { title: 'Count up', say: 'Q comes on with the third part and stays on while more parts arrive. The reset sets the value back to 0.', seconds: 6.5, tags: [['Part', '%I0.0', BUTTON], ['Reset', '%I0.1', BUTTON], ['Three parts', '%Q0.0']],
    networks: [['Count', [['NO', 'Part'], ['CTU', { instance: 'Counter', R: 'Reset', PV: '3' }], ['COIL', 'Three parts']]]], signals: ['Part', 'Reset', 'Counter.CV', 'Three parts'],
    steps: [...pulses('Part', 0.5, 5), ...press('Reset', [4.2, 4.6]), ...pulses('Part', 5.2, 2)] },
  CTD: { title: 'Count down', say: 'LD loads the start value. Q comes on when it has been counted down to 0, for example when a magazine is empty.', seconds: 6.5, tags: [['Taken', '%I0.0', BUTTON], ['Refilled', '%I0.1', BUTTON], ['Empty', '%Q0.0']],
    networks: [['Magazine with 3 parts', [['NO', 'Taken'], ['CTD', { instance: 'Counter', LD: 'Refilled', PV: '3' }], ['COIL', 'Empty']]]], signals: ['Taken', 'Refilled', 'Counter.CV', 'Empty'],
    steps: [...press('Refilled', [0.4, 0.8]), ...pulses('Taken', 1.2, 4), ...press('Refilled', [4.4, 4.8]), ...pulses('Taken', 5.4, 1)] },
  CTUD: { title: 'Count up and down', say: 'One value, counted in both directions. QU says that the car park is full, QD that it is empty.', seconds: 7.5, tags: [['Car in', '%I0.0', BUTTON], ['Car out', '%I0.1', BUTTON], ['Full', '%Q0.0'], ['Empty', '%Q0.1']],
    networks: [['Car park with 3 places', [['NO', 'Car in'], ['CTUD', { instance: 'Cars', CD: 'Car out', PV: '3', QD: 'Empty' }], ['COIL', 'Full']]]], signals: ['Car in', 'Car out', 'Cars.CV', 'Full', 'Empty'],
    steps: [...pulses('Car in', 0.6, 3), ...pulses('Car out', 3.6, 3), ...pulses('Car in', 6.2, 1)] },

  CMP: { title: 'Compare', say: 'The contact passes power while the level is at least 15000. With a level that trembles around the limit the lamp would flicker: see Switching with a gap among the patterns.', seconds: 6, tags: [LEVEL, LAMP],
    networks: [['High level', [cmp('>=', 'Level', '15000'), ['COIL', 'Lamp']]]], steps: [[0.5, 'Level', 2000, 3, 24000], [3.5, 'Level', 24000, 5.5, 5000]] },
  IN_RANGE: { title: 'Value within limits', say: 'The lamp is on while the level lies between the two limits. Two comparisons one after the other would do the same.', seconds: 6, tags: [LEVEL, ['Level good', '%Q0.0']],
    networks: [['Good level', [['IN_RANGE', { MIN: '8000', VAL: 'Level', MAX: '16000' }], ['COIL', 'Level good']]]], steps: [[0.5, 'Level', 0, 3, 24000], [3.5, 'Level', 24000, 5.5, 0]] },

  MOVE: { title: 'Copy a value', say: 'Two boxes choose between two values. A MOVE without power writes nothing, so a single box would leave the last value in place for ever.', seconds: 5, tags: [['Fast', '%I0.0', SWITCH], ['Speed', '%MW20']],
    networks: [['Fast', [['NO', 'Fast'], ['MOVE', { IN: '1500', OUT: 'Speed' }]]], ['Slow', [['NC', 'Fast'], ['MOVE', { IN: '400', OUT: 'Speed' }]]]], steps: press('Fast', [1, 3]) },
  ADD: { title: 'Add', say: 'The edge contact is the important part: without it the box would add 5 in every scan, a hundred times in a second.', seconds: 5, tags: [['Button', '%I0.0', BUTTON], ['Total', '%MW20'], ['Edge memory', '%M10.0']], signals: ['Button', 'Total'],
    networks: [['Five more for each press', [['P', { operand: 'Button', edge: 'Edge memory' }], ['ADD', { IN1: 'Total', IN2: '5', OUT: 'Total' }]]]], steps: pulses('Button', 0.5, 4, 1.1) },
  SUB: { title: 'Subtract', say: 'A box directly at the rail works in every scan, so the net weight always fits the gross weight. It may become negative.', seconds: 5, tags: [['Gross', '%IW64'], ['Net', '%MW20']],
    networks: [['Without the empty container', [['SUB', { IN1: 'Gross', IN2: '2000', OUT: 'Net' }]]]], steps: [[0.5, 'Gross', 0, 2.5, 9000], [3.5, 'Gross', 9000, 4, 2000]] },
  MUL: { title: 'Multiply', say: 'Int ends at 32767. If the product may be larger, choose DInt on the box and give OUT a tag of type DInt.', seconds: 5, tags: [['Crate', '%I0.0', BUTTON], ['Crates', '%MW20'], ['Bottles', '%MW22']],
    networks: [['Count the crates', [['NO', 'Crate'], ['CTU', { instance: 'Counter', PV: '100', CV: 'Crates' }]]], ['24 bottles in each', [['MUL', { IN1: 'Crates', IN2: '24', OUT: 'Bottles' }]]]], steps: pulses('Crate', 0.5, 6) },
  DIV: boxes('Divide', 'Whole numbers drop what is left over: 7 parts give 1 full box.'),
  MOD: boxes('Remainder of a division', 'The remainder is what DIV drops: with 7 parts, 3 lie loose. It goes round in a circle, which is useful for taking turns.'),
  NORM_X: scaling('Range to 0.0 to 1.0', 'An analog input gives 0 to 27648. NORM_X turns this into a share between 0.0 and 1.0.'),
  SCALE_X: scaling('0.0 to 1.0 to a range', 'SCALE_X turns the share into the unit that people use, here percent. Both boxes together are the usual way to read an analog sensor.'),

  CALL: { title: 'Call a function', say: 'While the function is not called its networks do not run. The lamp keeps the state it had last, and the button does nothing.', seconds: 6, tags: [['Enable', '%I0.0', SWITCH], ['Button', '%I0.1', BUTTON], LAMP],
    networks: [['Call the function', [['NO', 'Enable'], ['CALL', { fc: 'FC1' }]]]], fc: { name: 'Lamp control', networks: [['Lamp', [['NO', 'Button'], ['COIL', 'Lamp']]]] },
    steps: [...press('Enable', [0.5, 3], [5, 5.8]), ...press('Button', [1, 1.6], [2.4, 4.2])] },
};

export const PATTERNS = [
  { id: 'seal-in', title: 'Start and stop with two buttons', say: 'A contact of the motor lies parallel to Start and keeps the rung alive after the button is let go. Stop is a break contact, so it gives 1 at rest and a broken wire stops the motor. Since Stop lies behind the branch, it wins over Start.', seconds: 6,
    tags: [['Start', '%I0.0', BUTTON], ['Stop', '%I0.1', BREAK], ['Motor', '%Q0.0']],
    networks: [['Motor', [or([['NO', 'Start']], [['NO', 'Motor']]), ['NO', 'Stop'], ['COIL', 'Motor']]]],
    steps: [...press('Start', [0.6, 1], [4, 4.8]), [2.5, 'Stop', 0], [2.9, 'Stop', 1], [4.4, 'Stop', 0], [5.2, 'Stop', 1]] },
  { id: 'directions', title: 'Two directions that lock each other out', say: 'Each rung contains the closed contact of the other output, so both contactors can never be on together. On a real machine the contactors are also interlocked by wire, because a contactor can stick.', seconds: 7,
    tags: [['Up button', '%I0.0', BUTTON], ['Down button', '%I0.1', BUTTON], ['Stop', '%I0.2', BREAK], ['Motor up', '%Q0.0'], ['Motor down', '%Q0.1']],
    networks: [
      ['Up', [or([['NO', 'Up button']], [['NO', 'Motor up']]), ['NO', 'Stop'], ['NC', 'Motor down'], ['COIL', 'Motor up']]],
      ['Down', [or([['NO', 'Down button']], [['NO', 'Motor down']]), ['NO', 'Stop'], ['NC', 'Motor up'], ['COIL', 'Motor down']]],
    ],
    steps: [...press('Up button', [0.6, 1]), ...press('Down button', [1.8, 2.2], [4, 4.4]), [3, 'Stop', 0], [3.4, 'Stop', 1], [5.8, 'Stop', 0], [6.2, 'Stop', 1]] },
  { id: 'toggle', title: 'One button for on and off', say: 'The first network makes one scan out of the press. The second passes either "pressed now and it was off" or "not pressed now and it was on". Without the edge the light would change in every scan.', seconds: 6,
    tags: [['Button', '%I0.0', BUTTON], ['Light', '%Q0.0'], ['Pressed', '%M10.0'], ['Edge memory', '%M10.1']], signals: ['Button', 'Light'],
    networks: [
      ['One scan for each press', [['P', { operand: 'Button', edge: 'Edge memory' }], ['COIL', 'Pressed']]],
      ['Change the light', [or([['NO', 'Pressed'], ['NC', 'Light']], [['NC', 'Pressed'], ['NO', 'Light']]), ['COIL', 'Light']]],
    ],
    steps: press('Button', [0.6, 1], [2, 2.7], [3.6, 3.8], [4.8, 5.4]) },
  { id: 'flash', title: 'Flashing with two timers', say: 'Each timer starts the other one, so the time on and the time off can be chosen freely. If any even rhythm will do, the clock bits in %MB0 are shorter: %M0.5 flashes once a second.', seconds: 7,
    tags: [['Fault', '%I0.0', SWITCH], LAMP],
    networks: [
      ['Time off', [['NO', 'Fault'], ['NC', 'On time.Q'], ['TON', { instance: 'Off time', PT: 'T#400ms' }], ['COIL', 'Lamp']]],
      ['Time on', [['NO', 'Off time.Q'], ['TON', { instance: 'On time', PT: 'T#800ms' }]]],
    ],
    signals: ['Fault', 'Off time.ET', 'On time.ET', 'Lamp'], steps: press('Fault', [0.5, 6]) },
  { id: 'steps', title: 'A sequence of steps', say: 'Each step has a bit, and exactly one is on. A rung for each change reads: we are in this step and its condition is met, so set the next step and reset this one. The outputs come at the end and only look at the steps. The first scan switches on the first step.', seconds: 8,
    tags: [['Start', '%I0.0', BUTTON], ['Tank full', '%I0.1', SWITCH], ['Waiting', '%M10.0'], ['Filling', '%M10.1'], ['Mixing', '%M10.2'], ['Valve', '%Q0.0'], ['Mixer', '%Q0.1']],
    networks: [
      ['First scan', [['NO', '%M1.0'], ['S', 'Waiting']]],
      ['Waiting to Filling', [['NO', 'Waiting'], ['NO', 'Start'], out([['S', 'Filling']], [['R', 'Waiting']])]],
      ['Filling to Mixing', [['NO', 'Filling'], ['NO', 'Tank full'], out([['S', 'Mixing']], [['R', 'Filling']])]],
      ['Mixing to Waiting, after two seconds', [['NO', 'Mixing'], ['TON', { instance: 'Mixing time', PT: 'T#2s' }], out([['S', 'Waiting']], [['R', 'Mixing']])]],
      ['Valve', [['NO', 'Filling'], ['COIL', 'Valve']]],
      ['Mixer', [['NO', 'Mixing'], ['COIL', 'Mixer']]],
    ],
    steps: [...press('Start', [0.8, 1.1], [6.5, 6.8]), ...press('Tank full', [3, 5.6])] },
  { id: 'gap', title: 'Switching with a gap', say: 'The heater goes on below 9000 and off above 15000. Between the two limits it stays as it is, so it does not flicker when the value trembles.', seconds: 8,
    tags: [['Temperature', '%IW64'], ['Heater', '%Q0.0']],
    networks: [['Too cold', [cmp('<', 'Temperature', '9000'), ['S', 'Heater']]], ['Warm enough', [cmp('>', 'Temperature', '15000'), ['R', 'Heater']]]],
    steps: [[0, 'Temperature', 6000, 3, 17000], [3, 'Temperature', 17000, 6, 7000], [6, 'Temperature', 7000, 7.5, 14000]] },
  { id: 'alarm', title: 'An alarm that waits for somebody', say: 'A short fault is remembered. The acknowledgement works only after the fault has gone, so an alarm cannot be switched off while its cause is still there.', seconds: 7,
    tags: [['Fault', '%I0.0', SWITCH], ['Acknowledge', '%I0.1', BUTTON], ['Alarm', '%Q0.0']],
    networks: [['Alarm', [['NO', 'Fault'], ['S', 'Alarm']]], ['Acknowledge', [['NO', 'Acknowledge'], ['NC', 'Fault'], ['R', 'Alarm']]]],
    steps: [...press('Fault', [0.8, 1.2], [4, 6]), ...press('Acknowledge', [2.5, 2.9], [4.8, 5.2], [6.4, 6.7])] },
];
