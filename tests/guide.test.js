import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compile } from '../src/core/compile.js';
import { DEMOS, PATTERNS, runDemo } from '../src/core/guide.js';
import { INSTRUCTIONS } from '../src/core/instructions.js';
import { allItems, readProject } from '../src/core/program.js';

const lane = (demo, name) => {
  const { record } = demo;
  const i = record.signals.findIndex((s) => s.name === name);
  assert.ok(i >= 0, `no signal ${name}`);
  return record.values[i];
};
// When a signal is on, as [from, to] in seconds.
const spans = (demo, name) => {
  const { times } = demo.record;
  const out = [];
  lane(demo, name).forEach((v, i, all) => {
    if (v && !all[i - 1]) out.push([times[i] / 1000, null]);
    if (!v && all[i - 1]) out.at(-1)[1] = times[i] / 1000;
  });
  return out;
};
const near = (a, b) => assert.ok(Math.abs(a - b) <= 0.021, `${a} is not about ${b}`);

test('every instruction has a demonstration that uses it', () => {
  assert.deepEqual(Object.keys(DEMOS).sort(), Object.keys(INSTRUCTIONS).sort());
  for (const [type, demo] of Object.entries(DEMOS)) assert.ok([...allItems(runDemo(demo).project)].some(({ item }) => item.type === type), type);
});

for (const [name, demo] of [...Object.entries(DEMOS), ...PATTERNS.map((p) => [p.title, p])]) {
  test(`guide, ${name}: clean program, every signal moves, can be opened as a project`, () => {
    const run = runDemo(demo);
    assert.deepEqual(compile(run.project).messages, []);
    run.record.signals.forEach((s, i) => assert.ok(new Set(run.record.values[i]).size > 1, `${s.name} never changes`));
    assert.ok(demo.say.length > 20);
    assert.equal(readProject(JSON.stringify(run.project)).name, run.project.name);
  });
}

test('the timer pictures show what the timers do', () => {
  const on = runDemo(DEMOS.TON);
  assert.equal(spans(on, 'Lamp').length, 1);
  near(spans(on, 'Lamp')[0][0], spans(on, 'Switch').at(-1)[0] + 2);
  const off = runDemo(DEMOS.TOF);
  near(spans(off, 'Lamp')[0][0], spans(off, 'Switch')[0][0]);
  near(spans(off, 'Lamp').at(-1)[1], spans(off, 'Switch').at(-1)[1] + 2);
  const pulse = runDemo(DEMOS.TP);
  for (const [from, to] of spans(pulse, 'Lamp')) near(to - from, 2);
});

test('an edge gives one scan', () => {
  for (const type of ['P', 'N', 'P_TRIG', 'N_TRIG']) {
    const run = runDemo(DEMOS[type]);
    assert.equal(lane(run, 'Pulse').filter(Boolean).length, 1, type);
  }
});

test('SR and RS differ only while both inputs are on', () => {
  const both = (type) => {
    const run = runDemo(DEMOS[type]);
    const [set, reset, q] = ['Set', 'Reset', 'Lamp'].map((n) => lane(run, n));
    return new Set(q.filter((_, i) => set[i] && reset[i]));
  };
  assert.deepEqual([...both('SR')], [0]);
  assert.deepEqual([...both('RS')], [1]);
});

test('the controller of any moment can be asked for', () => {
  const run = runDemo(DEMOS.TON);
  const lamp = lane(run, 'Lamp');
  for (const n of [0, 100, lamp.findIndex(Boolean), lamp.length - 1]) {
    assert.equal(Number(run.cpuAt(n).peek('Lamp')), lamp[n]);
    assert.equal(run.cpuAt(n).scanCount, n + 1);
  }
});

test('patterns do what they are for', () => {
  const pattern = (id) => runDemo(PATTERNS.find((p) => p.id === id));
  const reversing = pattern('directions');
  const down = lane(reversing, 'Motor down');
  assert.ok(!lane(reversing, 'Motor up').some((v, i) => v && down[i]));
  assert.equal(spans(pattern('toggle'), 'Light').length, 2);
  const steps = pattern('steps');
  const bits = ['Waiting', 'Filling', 'Mixing'].map((n) => lane(steps, n));
  assert.ok(bits[0].every((_, i) => bits.reduce((sum, b) => sum + b[i], 0) === 1), 'exactly one step at any time');
});
