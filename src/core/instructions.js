// The instruction set. "in" and "out" name the pins that sit on the power wire.
// An argument of type "data" uses the data type chosen on the box.
// Direction "edge" is a memory bit that the instruction reads and writes.

const bit = (dir, hint) => ({ name: 'operand', type: 'Bool', dir, hint });
const edge = { name: 'edge', type: 'Bool', dir: 'edge', hint: 'Memory bit for the last state, for example %M10.0' };
const pin = (name, type, dir = 'in', optional = false, hint = '') => ({ name, type, dir, optional, hint });
const math = (name, sign, types, help) => ({
  group: 'Math', shape: 'box', label: name, name: help[0], in: 'EN', out: 'ENO', types,
  args: [pin('IN1', 'data'), pin('IN2', 'data'), pin('OUT', 'data', 'out')], sign, help: help[1],
});
const NUMBERS = ['Int', 'DInt', 'Real'];

export const INSTRUCTIONS = {
  NO: { group: 'Bit logic', shape: 'contact', glyph: '', name: 'Normally open contact', args: [bit('in')],
    help: 'Passes power while its bit is 1.' },
  NC: { group: 'Bit logic', shape: 'contact', glyph: '/', name: 'Normally closed contact', args: [bit('in')],
    help: 'Passes power while its bit is 0. A stop button wired as a break contact gives 1 at rest, so the program uses a normally open contact for it.' },
  NOT: { group: 'Bit logic', shape: 'contact', glyph: 'NOT', name: 'Invert the power', args: [],
    help: 'Turns power into no power and the other way round.' },
  P: { group: 'Bit logic', shape: 'contact', glyph: 'P', name: 'Rising edge of a bit', args: [bit('in'), edge],
    help: 'Passes power for one scan when its bit goes from 0 to 1. The memory bit below keeps the state of the last scan. Use each memory bit only once.' },
  N: { group: 'Bit logic', shape: 'contact', glyph: 'N', name: 'Falling edge of a bit', args: [bit('in'), edge],
    help: 'Passes power for one scan when its bit goes from 1 to 0.' },
  P_TRIG: { group: 'Bit logic', shape: 'box', label: 'P_TRIG', name: 'Rising edge of the power', in: 'CLK', out: 'Q', args: [{ ...edge, below: true }],
    help: 'Gives one scan of power when the power in front of it goes from 0 to 1.' },
  N_TRIG: { group: 'Bit logic', shape: 'box', label: 'N_TRIG', name: 'Falling edge of the power', in: 'CLK', out: 'Q', args: [{ ...edge, below: true }],
    help: 'Gives one scan of power when the power in front of it goes from 1 to 0.' },
  COIL: { group: 'Bit logic', shape: 'coil', glyph: '', name: 'Output coil', args: [bit('out')],
    help: 'Writes the power to its bit in every scan. Two coils on one bit overwrite each other: the last one wins.' },
  NCOIL: { group: 'Bit logic', shape: 'coil', glyph: '/', name: 'Negated output coil', args: [bit('out')],
    help: 'Writes the opposite of the power to its bit in every scan.' },
  S: { group: 'Bit logic', shape: 'coil', glyph: 'S', name: 'Set', args: [bit('out')],
    help: 'With power the bit becomes 1. Without power nothing happens, so the bit stays as it is.' },
  R: { group: 'Bit logic', shape: 'coil', glyph: 'R', name: 'Reset', args: [bit('out')],
    help: 'With power the bit becomes 0. Without power nothing happens.' },
  SR: { group: 'Bit logic', shape: 'box', label: 'SR', name: 'Flip-flop, reset wins', in: 'S', out: 'Q', args: [{ ...bit('out'), above: true }, pin('R1', 'Bool')],
    help: 'S sets the bit, R1 resets it. If both are 1 the bit is 0.' },
  RS: { group: 'Bit logic', shape: 'box', label: 'RS', name: 'Flip-flop, set wins', in: 'R', out: 'Q', args: [{ ...bit('out'), above: true }, pin('S1', 'Bool')],
    help: 'R resets the bit, S1 sets it. If both are 1 the bit is 1.' },

  TON: { group: 'Timers', shape: 'box', label: 'TON', name: 'On-delay timer', in: 'IN', out: 'Q', instance: 'timer', args: [pin('PT', 'Time'), pin('ET', 'Time', 'out', true)],
    help: 'Q becomes 1 when IN has been 1 for the time PT. When IN goes to 0 the timer starts over.' },
  TOF: { group: 'Timers', shape: 'box', label: 'TOF', name: 'Off-delay timer', in: 'IN', out: 'Q', instance: 'timer', args: [pin('PT', 'Time'), pin('ET', 'Time', 'out', true)],
    help: 'Q follows IN at once when it goes to 1, and stays 1 for the time PT after IN goes to 0.' },
  TP: { group: 'Timers', shape: 'box', label: 'TP', name: 'Pulse timer', in: 'IN', out: 'Q', instance: 'timer', args: [pin('PT', 'Time'), pin('ET', 'Time', 'out', true)],
    help: 'A rising edge at IN gives a pulse of exactly PT at Q. Further edges during the pulse change nothing.' },
  TONR: { group: 'Timers', shape: 'box', label: 'TONR', name: 'Accumulating timer', in: 'IN', out: 'Q', instance: 'timer', args: [pin('R', 'Bool', 'in', true), pin('PT', 'Time'), pin('ET', 'Time', 'out', true)],
    help: 'Adds up the time during which IN is 1, also over several periods. Only R clears it.' },

  CTU: { group: 'Counters', shape: 'box', label: 'CTU', name: 'Count up', in: 'CU', out: 'Q', instance: 'counter', args: [pin('R', 'Bool', 'in', true), pin('PV', 'Int'), pin('CV', 'Int', 'out', true)],
    help: 'Counts rising edges at CU. Q is 1 while CV is at least PV. R sets CV to 0.' },
  CTD: { group: 'Counters', shape: 'box', label: 'CTD', name: 'Count down', in: 'CD', out: 'Q', instance: 'counter', args: [pin('LD', 'Bool', 'in', true), pin('PV', 'Int'), pin('CV', 'Int', 'out', true)],
    help: 'Counts down at rising edges of CD. LD loads PV into CV. Q is 1 while CV is 0 or less.' },
  CTUD: { group: 'Counters', shape: 'box', label: 'CTUD', name: 'Count up and down', in: 'CU', out: 'QU', instance: 'counter',
    args: [pin('CD', 'Bool', 'in', true), pin('R', 'Bool', 'in', true), pin('LD', 'Bool', 'in', true), pin('PV', 'Int'), pin('QD', 'Bool', 'out', true), pin('CV', 'Int', 'out', true)],
    help: 'CU counts up and CD counts down. QU is 1 while CV is at least PV, QD while CV is 0 or less.' },

  CMP: { group: 'Compare', shape: 'compare', name: 'Compare two values', types: ['Int', 'DInt', 'Real', 'Time', 'Byte', 'Word', 'DWord'], ops: ['==', '<>', '>=', '<=', '>', '<'], args: [pin('IN1', 'data'), pin('IN2', 'data')],
    help: 'Passes power while the comparison between the upper and the lower value is true.' },
  IN_RANGE: { group: 'Compare', shape: 'box', label: 'IN_RANGE', name: 'Value within limits', in: '', out: '', types: NUMBERS, args: [pin('MIN', 'data'), pin('VAL', 'data'), pin('MAX', 'data')],
    help: 'Passes power while VAL lies between MIN and MAX, limits included.' },

  MOVE: { group: 'Move', shape: 'box', label: 'MOVE', name: 'Copy a value', in: 'EN', out: 'ENO', types: ['Int', 'DInt', 'Real', 'Time', 'Byte', 'Word', 'DWord'], args: [pin('IN', 'data'), pin('OUT', 'data', 'out')],
    help: 'Copies IN to OUT while EN has power.' },
  ADD: math('ADD', '+', NUMBERS, ['Add', 'OUT = IN1 + IN2 in every scan in which EN has power. ENO goes to 0 when the result does not fit the data type.']),
  SUB: math('SUB', '-', NUMBERS, ['Subtract', 'OUT = IN1 - IN2. ENO goes to 0 when the result does not fit the data type.']),
  MUL: math('MUL', '*', NUMBERS, ['Multiply', 'OUT = IN1 * IN2. ENO goes to 0 when the result does not fit the data type.']),
  DIV: math('DIV', '/', NUMBERS, ['Divide', 'OUT = IN1 / IN2. Whole numbers drop the remainder. ENO goes to 0 when IN2 is 0.']),
  MOD: math('MOD', 'mod', ['Int', 'DInt'], ['Remainder of a division', 'OUT is what remains when IN1 is divided by IN2.']),
  NORM_X: { group: 'Math', shape: 'box', label: 'NORM_X', name: 'Range to 0.0 to 1.0', in: 'EN', out: 'ENO', types: NUMBERS, args: [pin('MIN', 'data'), pin('VALUE', 'data'), pin('MAX', 'data'), pin('OUT', 'Real', 'out')],
    help: 'OUT = (VALUE - MIN) / (MAX - MIN). The first half of scaling an analog input: 0 to 27648 becomes 0.0 to 1.0.' },
  SCALE_X: { group: 'Math', shape: 'box', label: 'SCALE_X', name: '0.0 to 1.0 to a range', in: 'EN', out: 'ENO', types: ['Real', 'Int', 'DInt'], args: [pin('MIN', 'data'), pin('VALUE', 'Real'), pin('MAX', 'data'), pin('OUT', 'data', 'out')],
    help: 'OUT = VALUE * (MAX - MIN) + MIN. The second half of scaling: 0.0 to 1.0 becomes, for example, 0 to 100 percent.' },

  CALL: { group: 'Program', shape: 'box', label: 'CALL', name: 'Call a function (FC)', in: 'EN', out: 'ENO', args: [],
    help: 'Runs the networks of an FC while EN has power. Without power the FC is skipped and its outputs keep their last state.' },
};

export const GROUPS = ['Bit logic', 'Timers', 'Counters', 'Compare', 'Move', 'Math', 'Program'];
export const isInstruction = (type) => Object.hasOwn(INSTRUCTIONS, type);
export const argType = (item, arg) => (arg.type === 'data' ? item.dataType : arg.type);

// A rung has to end in something that acts, not in a contact.
export const canEndRung = (type) => ['coil', 'box'].includes(INSTRUCTIONS[type]?.shape) && !['P_TRIG', 'N_TRIG', 'IN_RANGE'].includes(type);
