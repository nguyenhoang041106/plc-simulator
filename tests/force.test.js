import assert from 'node:assert/strict';
import test from 'node:test';
import { start } from './helpers.js';

const tags = { In: '%I0.0', Lamp: '%Q0.0', Copy: '%Q0.1', Raw: '%IW64 Int', Seen: '%MW20 Int', Out: '%QW80 Int' };
const main = [
  [['NO', 'In'], ['COIL', 'Lamp']],
  [['NO', 'Lamp'], ['COIL', 'Copy']],
  [['MOVE', { IN: 'Raw', OUT: 'Seen' }]],
  [['MOVE', { IN: 'Raw', OUT: 'Out' }]],
];

test('a forced input replaces the terminal when the inputs are read', () => {
  const c = start({ tags, main });
  assert.equal(c.force('In', true).error, undefined);
  assert.equal(c.get('In'), false, 'not before the next scan');
  c.scan();
  assert.equal(c.get('In'), true);
  assert.equal(c.lamp('0.0'), true);
  assert.equal(c.input(0, 0), false, 'the terminal itself is still off');
  c.unforce('%I0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});

test('a forced output changes the terminal and not what the program sees', () => {
  const c = start({ tags, main });
  c.force('%Q0.0', true);
  c.scans(2);
  assert.equal(c.lamp('0.0'), true);
  assert.equal(c.get('Lamp'), false, 'the program still reads its own result');
  assert.equal(c.lamp('0.1'), false);
  c.unforce('%Q0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});

test('analog terminals can be forced', () => {
  const c = start({ tags, main });
  c.force('Raw', 1234);
  c.force('Out', 99);
  c.scan();
  assert.equal(c.get('Seen', 'Int'), 1234);
  assert.equal(c.analogOut(), 99);
});

test('forces stay through STOP, RUN and a memory reset, but STOP switches the outputs off', () => {
  const c = start({ tags, main });
  c.force('Copy', true);
  c.scan();
  c.stop();
  assert.equal(c.lamp('0.1'), false);
  c.memoryReset();
  c.run();
  c.scan();
  assert.equal(c.lamp('0.1'), true);
  assert.equal(c.forces.size, 1);
  c.unforceAll();
  c.scan();
  assert.equal(c.lamp('0.1'), false);
});

test('only terminals can be forced', () => {
  const c = start({ tags, main });
  assert.match(c.force('Seen', 5).error, /Only the terminals/);
  assert.match(c.force('%I0.7x', true).error, /./);
  assert.match(c.force('%I5.0', true).error, /Only the terminals/);
  assert.match(c.force('%QB0', 1).error, /Only the terminals/);
  assert.match(c.force('TRUE', true).error, /Only the terminals/);
  assert.equal(c.forces.size, 0);
});
