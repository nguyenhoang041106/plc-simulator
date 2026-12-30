import assert from 'node:assert/strict';
import test from 'node:test';
import { Trace, traceCsv } from '../src/core/trace.js';
import { project, start } from './helpers.js';

const p = project({
  tags: { In: '%I0.0', Lamp: '%Q0.0' },
  main: [[['NO', 'In'], ['TON', { instance: 'Delay', PT: 'T#50ms' }], ['COIL', 'Lamp']]],
});
const setup = (more = {}) => ({ signals: ['In', 'Lamp', 'Delay.ET'], trigger: '', edge: 'rising', seconds: 1, ...more });
const go = (c, t, n) => { for (let i = 0; i < n; i++) { c.scan(); t.sample(c); } };

test('without a trigger the last stretch is kept', () => {
  const c = start(p);
  const { trace, error } = Trace.start(setup(), p, c);
  assert.equal(error, undefined);
  go(c, trace, 250);
  c.on('0.0');
  go(c, trace, 3);
  const d = trace.data();
  assert.equal(d.times.length, 100);
  assert.equal(d.times.at(-1) - d.times[0], 990);
  assert.deepEqual(d.values[0].slice(-4), [0, 1, 1, 1]);
  assert.deepEqual(d.signals.map((s) => s.type), ['Bool', 'Bool', 'Time']);
  assert.equal(d.trigger, null);
  assert.equal(trace.state, 'recording');
  trace.stop();
  go(c, trace, 5);
  assert.equal(trace.data().times.at(-1), d.times.at(-1));
});

test('a trigger keeps a part before it and then fills up', () => {
  const c = start(p);
  const { trace } = Trace.start(setup({ trigger: 'Lamp' }), p, c);
  go(c, trace, 300);
  assert.equal(trace.state, 'waiting');
  c.on('0.0');
  go(c, trace, 200);
  assert.equal(trace.state, 'done');
  const d = trace.data();
  assert.equal(d.times.length, 100);
  assert.equal(d.trigger, 20, 'a fifth of the time lies before the trigger');
  assert.equal(d.values[1][19], 0);
  assert.equal(d.values[1][20], 1);
});

test('falling edge, and a signal that is already on does not trigger', () => {
  const c = start(p);
  c.on('0.0');
  c.scans(20);
  const { trace } = Trace.start(setup({ trigger: 'Lamp', edge: 'falling' }), p, c);
  go(c, trace, 10);
  assert.equal(trace.state, 'waiting');
  c.off('0.0');
  go(c, trace, 5);
  assert.equal(trace.state, 'triggered');
  assert.equal(trace.data().trigger, 10);
});

test('what cannot be recorded is reported', () => {
  const c = start(p);
  assert.match(Trace.start(setup({ signals: [] }), p, c).error, /signal/);
  assert.match(Trace.start(setup({ signals: ['Nope'] }), p, c).error, /Nope is not defined/);
  assert.match(Trace.start(setup({ trigger: 'Delay.ET' }), p, c).error, /Bool/);
});

test('the record can be saved as a table', () => {
  const c = start(p);
  const { trace } = Trace.start(setup(), p, c);
  go(c, trace, 2);
  assert.equal(traceCsv(trace.data()), 'Time in ms,"In","Lamp","Delay.ET"\r\n0,0,0,0\r\n10,0,0,0\r\n');
});
