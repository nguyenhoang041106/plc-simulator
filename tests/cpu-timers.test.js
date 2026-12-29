import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';

// One scan is 10 ms. Scan n runs at time (n - 1) * 10.
const timer = (type, args = {}) => start({ main: [[['NO', '%I0.0'], [type, { instance: 'T', PT: 'T#50ms', ET: '%MD20', ...args }], ['COIL', '%Q0.0']]] });
const et = (c) => c.get('%MD20', 'Time');
const trace = (c, inputs, n = 1) => inputs.map((v) => { v ? c.on('0.0') : c.off('0.0'); c.scans(n); return Number(c.lamp('0.0')); });

test('TON switches on exactly after PT', () => {
  const c = timer('TON');
  assert.deepEqual(trace(c, [0, 1, 1, 1, 1, 1, 1, 1]), [0, 0, 0, 0, 0, 0, 1, 1]);
  assert.equal(et(c), 50, 'ET stops at PT');
});

test('TON starts over when IN drops one scan early', () => {
  const c = timer('TON');
  assert.deepEqual(trace(c, [1, 1, 1, 1, 1, 0]), [0, 0, 0, 0, 0, 0]);
  assert.equal(et(c), 0);
  assert.deepEqual(trace(c, [1, 1, 1, 1, 1, 1, 0]), [0, 0, 0, 0, 0, 1, 0]);
});

test('TON with PT = 0 passes the power at once', () => {
  assert.deepEqual(trace(timer('TON', { PT: 'T#0ms' }), [1, 1, 0]), [1, 1, 0]);
});

test('TOF holds for PT and is restarted by a new input', () => {
  const c = timer('TOF');
  assert.deepEqual(trace(c, [0, 1, 0, 0, 0, 0, 0, 0]), [0, 1, 1, 1, 1, 1, 1, 0]);
  assert.equal(et(c), 50);
  assert.deepEqual(trace(c, [1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
});

test('TOF is off when its input was never on', () => {
  assert.deepEqual(trace(timer('TOF'), [0, 0, 0]), [0, 0, 0]);
});

test('TP gives a pulse of PT whatever the input does', () => {
  assert.deepEqual(trace(timer('TP'), [1, 0, 1, 0, 1, 1, 1, 1]), [1, 1, 1, 1, 1, 0, 0, 0]);
  const long = timer('TP');
  assert.deepEqual(trace(long, [1, 1, 1, 1, 1, 1, 1]), [1, 1, 1, 1, 1, 0, 0]);
  assert.equal(et(long), 50, 'ET stays while IN is 1');
  assert.deepEqual(trace(long, [0]), [0]);
  assert.equal(et(long), 0);
  assert.deepEqual(trace(long, [1]), [1]);
});

test('TONR adds up several periods until R', () => {
  const c = timer('TONR', { R: '%I0.1' });
  assert.deepEqual(trace(c, [1, 1, 1]), [0, 0, 0]);
  assert.equal(et(c), 20);
  trace(c, [0, 0, 0, 0]);
  const kept = et(c);
  assert.ok(kept >= 20 && kept <= 30, 'the time up to the falling edge is kept');
  assert.deepEqual(trace(c, [1, 1, 1, 1, 1]).at(-1), 1);
  assert.deepEqual(trace(c, [0, 0]), [1, 1], 'Q stays after IN falls');
  c.on('0.1');
  assert.deepEqual(trace(c, [1, 1]), [0, 0]);
  assert.equal(et(c), 0);
  c.off('0.1');
  assert.deepEqual(trace(c, [1, 1, 1, 1, 1, 1, 1]).at(-1), 1, 'counts again after the reset');
});

test('a new PT counts from the next start, not during the run', () => {
  const c = start({ main: [[['NO', '%I0.1'], ['MOVE', { dataType: 'Time', IN: 'T#20ms', OUT: '%MD30' }]], [['NC', '%I0.1'], ['MOVE', { dataType: 'Time', IN: 'T#50ms', OUT: '%MD30' }]], [['NO', '%I0.0'], ['TON', { instance: 'T', PT: '%MD30' }], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scans(2);
  c.on('0.1');
  c.scans(3);
  assert.equal(c.lamp('0.0'), false, 'still the old 50 ms');
  c.scan();
  assert.equal(c.lamp('0.0'), true);
  c.off('0.0');
  c.scan();
  c.on('0.0');
  c.scans(3);
  assert.equal(c.lamp('0.0'), true, 'now 20 ms');
});

test('reading Timer.Q brings the timer up to date at that moment', () => {
  const c = start({ main: [[['NO', 'T.Q'], ['COIL', '%Q0.1']], [['NO', '%I0.0'], ['TON', { instance: 'T', PT: 'T#20ms' }], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scans(2);
  assert.equal(c.lamp('0.1'), false);
  c.scan();
  assert.equal(c.lamp('0.1'), true, 'the contact above the timer sees the end in the same scan');
});

test('a timer that restarts itself needs a bit behind Q, not Timer.Q', () => {
  const pulses = (contact) => {
    const c = start({ main: [[['NC', contact], ['TON', { instance: 'T', PT: 'T#30ms' }], ['COIL', '%M10.0']], [['NO', '%M10.0'], ['ADD', { IN1: '%MW12', IN2: '1', OUT: '%MW12' }]]] });
    c.scans(41);
    return c.get('%MW12', 'Int');
  };
  assert.equal(pulses('%M10.0'), 8, 'one pulse every 50 ms: PT and two scans');
  assert.equal(pulses('T.Q'), 0, 'the contact resets the timer before Q is ever used');
});

test('a timer in a function that is not called stands still until something looks at it', () => {
  const c = start({ main: [[['NO', '%I0.1'], ['CALL', { fc: 'FC1' }]]], fcs: [[[['NO', '%I0.0'], ['TON', { instance: 'T', PT: 'T#50ms' }], ['COIL', '%Q0.0']]]] });
  c.on('0.0', '0.1');
  c.scans(2);
  c.off('0.1');
  c.scans(20);
  assert.equal(c.lamp('0.0'), false);
  c.on('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), true, 'the time went on meanwhile');
});

test('a restart starts timers from zero', () => {
  const c = timer('TON');
  c.on('0.0');
  c.scans(4);
  c.stop();
  c.run();
  c.scans(5);
  assert.equal(c.lamp('0.0'), false);
  c.scan();
  assert.equal(c.lamp('0.0'), true);
});

test('a longer cycle makes a timer late, never early', () => {
  const c = start({ cycleMs: 40, main: [[['NO', '%I0.0'], ['TON', { instance: 'T', PT: 'T#50ms' }], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scans(2);
  assert.equal(c.lamp('0.0'), false);
  c.scan();
  assert.equal(c.lamp('0.0'), true);
});

test('looking at a timer from outside does not change it', () => {
  const c = timer('TON');
  c.on('0.0');
  c.scans(3);
  const before = JSON.stringify(c.instances);
  c.get('T.Q');
  c.get('T.ET', 'Time');
  assert.equal(JSON.stringify(c.instances), before);
});
