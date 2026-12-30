import assert from 'node:assert/strict';
import test from 'node:test';
import { runChecks } from '../src/core/bench.js';
import { compile } from '../src/core/compile.js';
import { EXERCISES, exerciseProject, findExercise, putSolution } from '../src/core/exercises.js';
import { readProject } from '../src/core/program.js';
import { or } from '../src/core/rungs.js';

const cmp = (op, IN1, IN2) => ['CMP', { op, IN1, IN2 }];

const solved = (e) => { const p = exerciseProject(e); putSolution(p, e); return p; };
const story = (r) => r.problem ?? r.checks.filter((c) => !c.ok).map((c) => `${c.text}: ${c.time.toFixed(2)} s ${c.why}`).join('\n');

for (const e of EXERCISES) {
  test(`${e.title}: the solution passes, the starting point does not`, () => {
    const p = solved(e);
    assert.deepEqual(compile(p).messages, [], 'the solution has no messages');
    const result = runChecks(e, p);
    assert.ok(result.passed, story(result));
    const begin = runChecks(e, exerciseProject(e));
    assert.ok(begin.problem || !begin.passed);
    assert.ok(e.hints.length >= 2 && e.points.length >= 2);
    assert.equal(readProject(JSON.stringify(p)).exercise, e.id);
  });
}

// Replaces networks of the solution, adds tags, and returns the failed checks.
function attempt(id, networks, tags = []) {
  const e = findExercise(id);
  const own = { ...e, solution: { tags: [...(e.solution.tags ?? []), ...tags], networks: typeof networks === 'function' ? networks(structuredClone(e.solution.networks)) : networks } };
  const p = exerciseProject(e);
  putSolution(p, own);
  const result = runChecks(e, p);
  assert.equal(result.problem, undefined);
  return result.checks.filter((c) => !c.ok);
}
const fails = (list, check, why) => {
  const c = list.find((x) => x.text === check);
  assert.ok(c, `${check} should fail, failed: ${list.map((x) => x.text).join(', ')}`);
  assert.match(c.why, why);
  assert.ok(c.trace.data().times.length > 0);
};

test('typical mistakes are found and explained', () => {
  fails(attempt('stairs', [['', [or([['NO', 'Switch bottom']], [['NO', 'Switch top']]), ['COIL', 'Light']]]]), 'On at the bottom, off at the top', /should be off after the second switch/);
  fails(attempt('start-stop', [['', [or([['NO', 'Start']], [['NO', 'Motor']]), ['NC', 'Stop'], ['NO', 'Overload OK'], ['COIL', 'Motor']]]]), 'Start switches on, and the motor stays on', /Motor should be on after Start/);
  fails(attempt('start-stop', [['', [or([['NO', 'Start']], [['NO', 'Motor'], ['NO', 'Stop'], ['NO', 'Overload OK']]), ['COIL', 'Motor']]]]), 'Stop is stronger than Start', /both buttons/);
  fails(attempt('start-stop', [['', [['NO', 'Start'], ['S', 'Motor']]], ['', [['NC', 'Stop'], ['R', 'Motor']]]]), 'Overload stops the motor for good', /overload relay opened/);
  fails(attempt('stair-timer', [['', [or([['NO', 'Button ground floor']], [['NO', 'Button first floor']]), ['TP', { instance: 'T', PT: 'T#10s' }], ['COIL', 'Light']]]]), 'A second press starts the time anew', /second press/);
  fails(attempt('count', (n) => [['', [['NO', 'Part sensor'], ['CTU', { instance: 'Parts', R: 'New box', PV: '5' }], ['COIL', 'Box full']]], n[1]]), 'The belt runs and stops after the sixth part', /after five parts/);
  fails(attempt('fault-lamp', [['', [['NO', 'Fault'], ['NO', 'Clock 1 Hz'], ['COIL', 'Fault lamp']]]]), 'A short fault is not missed', /0 times/);
  fails(attempt('thermostat', [['', [cmp('<', 'Sensor', '11059'), ['COIL', 'Heater']]]]), 'In between it keeps its state', /at 50 degrees, because 60/);
});

test('missing interlocks break the machines', () => {
  const without = (operand, title) => (networks) => networks.map(([t, rung]) => [t, t === title ? rung.filter((e) => !(Array.isArray(e) && e[1] === operand)) : rung]);
  const direction = (button, motor) => ['', [or([['NO', button]], [['NO', motor]]), ['NO', 'Stop'], ['COIL', motor]]];
  fails(attempt('reversing', [direction('Left', 'Motor left'), direction('Right', 'Motor right')]), 'Never both together', /Both contactors/);
  fails(attempt('door', (n) => without('Motor up', 'Close')(without('Motor down', 'Open')(n))), 'No short circuit, whatever is pressed', /short circuit/);
  fails(attempt('door', without('Door is open', 'Open')), 'Opens after a short press and stops at the end', /Motor up should be off|burned out/);
  fails(attempt('door-beam', findExercise('door').solution.networks), 'The car is spared and the door opens again', /beam/);
  fails(attempt('mixer', without('Level high', 'Full, now stir and heat')), 'One batch as ordered', /held only/);
  fails(attempt('mixer', (n) => n.filter(([t]) => t !== 'Stop ends every step')), 'Stop switches everything off', /should be off after Stop/);
  fails(attempt('pumps', (n) => n.filter(([t]) => t !== 'Whose turn it is')), 'The pumps take turns', /take turns/);
  fails(attempt('picker', without('Arm is up', 'Up: swing')), 'Four parts in 40 seconds', /sideways/);
  fails(attempt('picker', (n) => n.map(([t, r]) => [t, t === 'Running' ? [['NO', 'Start button'], ['COIL', 'Running']] : r])), 'Four parts in 40 seconds', /parts were put/);
});

test('other ways to the same result pass too', () => {
  const none = (list) => assert.deepEqual(list.map((c) => `${c.text}: ${c.why}`), []);
  none(attempt('start-stop', [['', [['NO', 'Start'], ['S', 'Motor']]], ['', [or([['NC', 'Stop']], [['NC', 'Overload OK']]), ['R', 'Motor']]]]));
  none(attempt('thermostat', [['', [cmp('<', 'Sensor', '11059'), ['S', 'Heater']]], ['', [cmp('>', 'Sensor', '16588'), ['R', 'Heater']]], ['', [cmp('>', 'Sensor', '22118'), ['TON', { instance: 'T', PT: 'T#3s' }], ['COIL', 'Alarm']]]]));
  none(attempt('fault-lamp', (n) => [n[0], n[1],
    ['', [['NO', 'Not acknowledged'], ['NC', 'B'], ['TON', { instance: 'T1', PT: 'T#500ms' }], ['COIL', 'A']]],
    ['', [['NO', 'A'], ['TON', { instance: 'T2', PT: 'T#500ms' }], ['COIL', 'B']]],
    ['', [or([['NO', 'Not acknowledged'], ['NC', 'A']], [['NC', 'Not acknowledged'], ['NO', 'Fault']]), ['COIL', 'Fault lamp']]]], [['A', '%M20.0', 'Bool'], ['B', '%M20.1', 'Bool']]));
});

test('programs that cannot be checked say why', () => {
  const e = findExercise('stairs');
  const p = solved(e);
  p.cycleMs = 200;
  assert.match(runChecks(e, p).problem, /200 ms/);
  p.cycleMs = 10;
  p.tags = [];
  assert.match(runChecks(e, p).problem, /errors/);
});

test('the solutions pass at every cycle time that can be checked', () => {
  for (const cycleMs of [1, 20, 50]) for (const e of EXERCISES) {
    const p = Object.assign(solved(e), { cycleMs });
    const result = runChecks(e, p);
    assert.ok(result.passed, `${cycleMs} ms, ${e.title}\n${story(result)}`);
  }
});

test('names of tags are free, only the terminals count', () => {
  const e = findExercise('stairs');
  const p = JSON.parse(JSON.stringify(solved(e)).replaceAll('Switch top', 'Upper one'));
  assert.ok(runChecks(e, p).passed);
});
