// What each instruction does when a scan reaches it. Every function gets the
// machine m, the compiled node n and the power in front of it, and returns
// the power behind it.

import { runCounter, runTimer } from './timers.js';
import { TYPES, wrap } from './types.js';

const COMPARE = {
  '==': (a, b) => a === b, '<>': (a, b) => a !== b,
  '>=': (a, b) => a >= b, '<=': (a, b) => a <= b,
  '>': (a, b) => a > b, '<': (a, b) => a < b,
};

// Rounds halves to the even neighbour, like the instruction ROUND.
function round(value) {
  const low = Math.floor(value);
  const rest = value - low;
  if (rest !== 0.5) return Math.round(value);
  return low % 2 === 0 ? low : low + 1;
}

const fits = (type, value) => (type === 'Real' ? Number.isFinite(Math.fround(value)) : value >= TYPES[type].min && value <= TYPES[type].max);

const ARITHMETIC = {
  ADD: (a, b) => a + b,
  SUB: (a, b) => a - b,
  MUL: (a, b) => a * b,
  DIV: (a, b, type) => (type === 'Real' ? a / b : Math.trunc(a / b)),
  MOD: (a, b) => a % b,
};

function arithmetic(m, n, power) {
  if (!power) return false;
  const a = m.read(n.refs.IN1);
  const b = m.read(n.refs.IN2);
  if (b === 0 && n.dataType !== 'Real' && (n.type === 'DIV' || n.type === 'MOD')) {
    m.write(n.refs.OUT, 0);
    return false;
  }
  const exact = ARITHMETIC[n.type](a, b, n.dataType);
  // The product of two DInt values can lose its low bits as a plain number.
  m.write(n.refs.OUT, n.type === 'MUL' && n.dataType !== 'Real' ? wrap(n.dataType, Math.imul(a, b)) : wrap(n.dataType, exact));
  return fits(n.dataType, exact);
}

const contact = (test) => (m, n, power) => test(m.read(n.refs.operand)) && power;
const edge = (rising) => (m, n, power) => {
  const now = m.read(n.refs.operand);
  const before = m.read(n.refs.edge);
  m.write(n.refs.edge, now);
  return power && now !== before && now === rising;
};
const trigger = (rising) => (m, n, power) => {
  const before = m.read(n.refs.edge);
  m.write(n.refs.edge, power);
  return power !== before && power === rising;
};
const timer = (m, n, power) => {
  const t = m.instance(n.instance);
  const q = runTimer(t, n.type, power, m.read(n.refs.PT), m.time, m.readOr(n.refs.R, false));
  m.writeIf(n.refs.ET, t.ET);
  return q;
};
const counter = (inputs, q) => (m, n, power) => {
  const c = m.instance(n.instance);
  runCounter(c, { ...inputs(power, m, n), R: m.readOr(n.refs.R, false), LD: m.readOr(n.refs.LD, false), PV: m.read(n.refs.PV) });
  m.writeIf(n.refs.CV, c.CV);
  m.writeIf(n.refs.QD, c.QD);
  return c[q];
};

export const EXECUTE = {
  NO: contact((bit) => bit),
  NC: contact((bit) => !bit),
  NOT: (m, n, power) => !power,
  P: edge(true),
  N: edge(false),
  P_TRIG: trigger(true),
  N_TRIG: trigger(false),
  COIL: (m, n, power) => { m.write(n.refs.operand, power); return power; },
  NCOIL: (m, n, power) => { m.write(n.refs.operand, !power); return power; },
  S: (m, n, power) => { if (power) m.write(n.refs.operand, true); return power; },
  R: (m, n, power) => { if (power) m.write(n.refs.operand, false); return power; },
  SR: (m, n, power) => {
    if (power) m.write(n.refs.operand, true);
    if (m.read(n.refs.R1)) m.write(n.refs.operand, false);
    return m.read(n.refs.operand);
  },
  RS: (m, n, power) => {
    if (power) m.write(n.refs.operand, false);
    if (m.read(n.refs.S1)) m.write(n.refs.operand, true);
    return m.read(n.refs.operand);
  },
  TON: timer, TOF: timer, TP: timer, TONR: timer,
  CTU: counter((up) => ({ up }), 'QU'),
  CTD: counter((down) => ({ down }), 'QD'),
  CTUD: counter((up, m, n) => ({ up, down: m.readOr(n.refs.CD, false) }), 'QU'),
  CMP: (m, n, power) => COMPARE[n.op](m.read(n.refs.IN1), m.read(n.refs.IN2)) && power,
  IN_RANGE: (m, n, power) => {
    const value = m.read(n.refs.VAL);
    return power && value >= m.read(n.refs.MIN) && value <= m.read(n.refs.MAX);
  },
  MOVE: (m, n, power) => { if (power) m.write(n.refs.OUT, m.read(n.refs.IN)); return power; },
  ADD: arithmetic, SUB: arithmetic, MUL: arithmetic, DIV: arithmetic, MOD: arithmetic,
  NORM_X: (m, n, power) => {
    if (!power) return false;
    const [min, max] = [m.read(n.refs.MIN), m.read(n.refs.MAX)];
    if (!(min < max)) return false;
    m.write(n.refs.OUT, wrap('Real', (m.read(n.refs.VALUE) - min) / (max - min)));
    return true;
  },
  SCALE_X: (m, n, power) => {
    if (!power) return false;
    const [min, max] = [m.read(n.refs.MIN), m.read(n.refs.MAX)];
    if (!(min < max)) return false;
    const exact = m.read(n.refs.VALUE) * (max - min) + min;
    const value = n.dataType === 'Real' ? exact : round(exact);
    m.write(n.refs.OUT, wrap(n.dataType, value));
    return fits(n.dataType, value);
  },
};
