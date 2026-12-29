import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/core/compile.js';
import { EXAMPLES } from '../src/core/examples.js';
import { readProject, sameProgram } from '../src/core/program.js';
import { start } from './helpers.js';

const load = (id) => start(EXAMPLES.find((e) => e.id === id).make());
const seconds = (c, s) => c.scans(Math.round((s * 1000) / c.program.cycleMs));
const push = (c, a) => { c.on(a); c.scan(); c.off(a); c.scan(); };
const lamps = (c, ...list) => list.map((a) => Number(c.lamp(a)));

for (const e of EXAMPLES) {
  test(`${e.id}: compiles without a message and survives saving`, () => {
    const p = e.make();
    assert.deepEqual(compile(p).messages.map((m) => m.text), []);
    assert.ok(sameProgram(readProject(JSON.stringify(p)), p));
    assert.ok(e.title && e.text && p.about.length > 40);
    for (const b of p.blocks) for (const n of b.networks) assert.ok(n.title, 'every network has a title');
  });
}

test('motor: start, hold, stop, broken stop wire, overload', () => {
  const c = load('motor');
  c.on('0.1', '0.2');
  c.scans(3);
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [0, 1, 0]);
  push(c, '0.0');
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [1, 0, 0]);
  c.off('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), false, 'stop, or a broken wire');
  c.on('0.1');
  push(c, '0.0');
  c.off('0.2');
  c.scan();
  assert.deepEqual(lamps(c, '0.0', '0.2'), [0, 1], 'overload trips');
  c.on('0.2');
  c.scans(5);
  assert.equal(c.lamp('0.0'), false, 'no restart by itself');
});

test('star-delta: star first, a pause, then delta, never both', () => {
  const c = load('star-delta');
  c.on('0.1', '0.2');
  c.scan();
  push(c, '0.0');
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [1, 1, 0]);
  let gap = 0;
  for (let i = 0; i < 700; i++) {
    c.scan();
    const [main, star, delta] = lamps(c, '0.0', '0.1', '0.2');
    assert.ok(!(star && delta), 'star and delta together would be a short circuit');
    if (main && !star && !delta) gap++;
  }
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [1, 0, 1]);
  assert.ok(gap >= 5 && gap <= 7, `pause of ${gap} scans`);
  c.off('0.1');
  c.scan();
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [0, 0, 0]);
});

test('flasher: long and short times alternate while switched on', () => {
  const c = load('flasher');
  c.scans(50);
  assert.equal(c.lamp('0.0'), false);
  c.on('0.0');
  let changes = 0;
  let onScans = 0;
  let last = false;
  for (let i = 0; i < 1000; i++) {
    c.scan();
    const now = c.lamp('0.0');
    if (now !== last) changes++;
    if (now) onScans++;
    last = now;
  }
  assert.ok(changes >= 18 && changes <= 21, `${changes} changes in 10 s`);
  assert.ok(onScans > 640 && onScans < 760, `on for ${onScans} of 1000 scans`);
});

test('car park: counts in and out, never below zero, sign and barrier', () => {
  const c = load('car-park');
  c.scan();
  assert.deepEqual(lamps(c, '0.0', '0.1'), [1, 0]);
  push(c, '0.1');
  assert.equal(c.get('Cars', 'Int'), 0, 'nobody can leave an empty car park');
  for (let i = 0; i < 5; i++) push(c, '0.0');
  c.scan();
  assert.equal(c.get('Cars', 'Int'), 5);
  assert.equal(c.get('Free places', 'Int'), 0);
  assert.deepEqual(lamps(c, '0.0', '0.1'), [0, 1]);
  push(c, '0.1');
  c.scan();
  assert.deepEqual(lamps(c, '0.0', '0.1'), [1, 0]);
});

test('tank level: scaling, pump with two switching points, alarm delay', () => {
  const c = load('level');
  c.on('0.0');
  const level = (percent) => { c.setAnalog(0, (percent / 100) * 27648); seconds(c, 0.1); };
  level(50);
  assert.ok(Math.abs(c.get('Level', 'Real') - 50) < 0.01);
  assert.equal(c.lamp('0.0'), false);
  level(19);
  assert.equal(c.lamp('0.0'), true, 'below 20 the pump starts');
  level(50);
  assert.equal(c.lamp('0.0'), true, 'and keeps running in between');
  level(81);
  assert.equal(c.lamp('0.0'), false);
  level(50);
  assert.equal(c.lamp('0.0'), false);
  level(96);
  assert.equal(c.lamp('0.1'), false);
  seconds(c, 2.1);
  assert.equal(c.lamp('0.1'), true);
  assert.ok(Math.abs(c.analogOut() - 0.96 * 27648) <= 1);
});

test('alarm: the first fault is remembered, blinks until acknowledged, stays while present', () => {
  const c = load('alarm');
  c.on('0.0', '0.1');
  seconds(c, 1);
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [0, 0, 0]);
  c.off('0.1');
  c.scan();
  c.off('0.0');
  c.scan();
  let first = 0;
  let second = 0;
  for (let i = 0; i < 200; i++) { c.scan(); first += c.lamp('0.0'); second += c.lamp('0.1'); }
  assert.equal(first, 200, 'the later fault is lit without blinking');
  assert.ok(second > 80 && second < 120, 'the first one blinks');
  assert.equal(c.lamp('0.2'), true, 'horn');
  push(c, '0.2');
  assert.equal(c.lamp('0.2'), false);
  seconds(c, 1);
  assert.deepEqual(lamps(c, '0.0', '0.1'), [1, 1], 'still broken, still lit');
  c.on('0.0', '0.1');
  c.scans(3);
  assert.deepEqual(lamps(c, '0.0', '0.1', '0.2'), [0, 0, 0]);
});

test('blocks: startup sets the recipe, one button switches the light, the function runs on demand', () => {
  const c = load('blocks');
  c.scan();
  assert.equal(c.get('Target', 'Int'), 5);
  push(c, '0.0');
  assert.equal(c.lamp('0.0'), true);
  c.scans(5);
  push(c, '0.0');
  assert.equal(c.lamp('0.0'), false);
  c.on('0.1');
  for (let i = 0; i < 5; i++) push(c, '0.2');
  assert.equal(c.lamp('0.1'), true);
  c.off('0.1');
  push(c, '0.2');
  assert.equal(c.lamp('0.1'), true, 'the skipped function leaves its output alone');
});
