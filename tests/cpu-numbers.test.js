import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers.js';

const pulse = (c, a, n = 1) => { for (let i = 0; i < n; i++) { c.on(a); c.scan(); c.off(a); c.scan(); } };
const cv = (c) => c.get('%MW20', 'Int');

test('CTU counts edges, not scans, and passes at PV', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CTU', { instance: 'C', R: '%I0.1', PV: '3', CV: '%MW20' }], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scans(10);
  assert.equal(cv(c), 1);
  c.off('0.0');
  c.scan();
  pulse(c, '0.0');
  assert.equal(c.lamp('0.0'), false);
  pulse(c, '0.0');
  assert.equal(c.lamp('0.0'), true);
  pulse(c, '0.0');
  assert.equal(cv(c), 4, 'counts on beyond PV');
  c.on('0.1');
  c.scan();
  assert.deepEqual([cv(c), c.lamp('0.0')], [0, false]);
  pulse(c, '0.0');
  assert.equal(cv(c), 0, 'R blocks counting');
  c.on('0.0');
  c.scan();
  c.off('0.1');
  c.scan();
  assert.equal(cv(c), 0, 'an edge during R is used up');
});

test('counters stop at the limits of Int', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CTUD', { instance: 'C', CD: '%I0.1', LD: '%I0.2', PV: '%MW30', CV: '%MW20' }], ['COIL', '%Q0.0']]] });
  const load = (v) => { c.poke('%MW30', 'Int', v); c.on('0.2'); c.scan(); c.off('0.2'); c.scan(); };
  load(32766);
  pulse(c, '0.0', 3);
  assert.equal(cv(c), 32767);
  load(-32767);
  pulse(c, '0.1', 3);
  assert.equal(cv(c), -32768);
});

test('CTD loads, counts down and passes at zero', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CTD', { instance: 'C', LD: '%I0.1', PV: '2', CV: '%MW20' }], ['COIL', '%Q0.0']]] });
  c.scan();
  assert.equal(c.lamp('0.0'), true, 'CV starts at 0');
  c.on('0.1');
  c.scan();
  assert.deepEqual([cv(c), c.lamp('0.0')], [2, false]);
  c.off('0.1');
  pulse(c, '0.0');
  assert.equal(c.lamp('0.0'), false);
  pulse(c, '0.0', 2);
  assert.deepEqual([cv(c), c.lamp('0.0')], [-1, true]);
});

test('CTUD: both edges at once cancel out, R beats LD, LD beats counting', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CTUD', { instance: 'C', CD: '%I0.1', R: '%I0.2', LD: '%I0.3', PV: '5', QD: '%Q0.1', CV: '%MW20' }], ['COIL', '%Q0.0']]] });
  c.scan();
  assert.equal(c.lamp('0.1'), true);
  pulse(c, '0.0', 2);
  assert.equal(cv(c), 2);
  c.on('0.0', '0.1');
  c.scan();
  c.off('0.0', '0.1');
  c.scan();
  assert.equal(cv(c), 2);
  c.on('0.3', '0.0');
  c.scan();
  assert.deepEqual([cv(c), c.lamp('0.0'), c.lamp('0.1')], [5, true, false]);
  c.on('0.2');
  c.scan();
  assert.deepEqual([cv(c), c.lamp('0.0'), c.lamp('0.1')], [0, false, true]);
});

test('counters are cleared by a restart', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CTU', { instance: 'C', PV: '3', CV: '%MW20' }]]] });
  pulse(c, '0.0', 2);
  c.stop();
  c.run();
  c.scan();
  assert.equal(cv(c), 0);
});

test('comparisons in each type', () => {
  const pass = (op, dataType, IN1, IN2) => {
    const c = start({ main: [[['CMP', { op, dataType, IN1, IN2 }], ['COIL', '%Q0.0']]] });
    c.scan();
    return c.lamp('0.0');
  };
  assert.equal(pass('>=', 'Int', '5', '5'), true);
  assert.equal(pass('>', 'Int', '5', '5'), false);
  assert.equal(pass('<', 'Int', '-1', '0'), true);
  assert.equal(pass('<=', 'Real', '1.5', '1.4'), false);
  assert.equal(pass('<>', 'DInt', '70000', '70001'), true);
  assert.equal(pass('==', 'Time', 'T#60s', 'T#1m'), true);
  assert.equal(pass('>', 'Word', '16#FFFF', '16#0001'), true, 'a word has no sign');
});

test('IN_RANGE includes its limits', () => {
  const c = start({ main: [[['IN_RANGE', { MIN: '10', VAL: '%MW10', MAX: '20' }], ['COIL', '%Q0.0']]] });
  const seen = [9, 10, 20, 21].map((v) => { c.poke('%MW10', 'Int', v); c.scan(); return c.lamp('0.0'); });
  assert.deepEqual(seen, [false, true, true, false]);
});

const calc = (type, dataType, IN1, IN2) => {
  const out = dataType === 'Int' ? '%MW10' : '%MD10';
  const c = start({ main: [[[type, { dataType, IN1, IN2, OUT: out }], ['COIL', '%Q0.0']]] });
  c.scan();
  return [c.get(out, dataType), c.lamp('0.0')];
};

test('whole number arithmetic', () => {
  assert.deepEqual(calc('ADD', 'Int', '2', '3'), [5, true]);
  assert.deepEqual(calc('SUB', 'Int', '2', '3'), [-1, true]);
  assert.deepEqual(calc('MUL', 'DInt', '70000', '3'), [210000, true]);
  assert.deepEqual(calc('DIV', 'Int', '-7', '2'), [-3, true]);
  assert.deepEqual(calc('MOD', 'Int', '-7', '2'), [-1, true]);
});

test('a result that does not fit clears ENO', () => {
  assert.deepEqual(calc('ADD', 'Int', '32767', '1'), [-32768, false]);
  assert.deepEqual(calc('MUL', 'DInt', '2147483647', '2147483647'), [1, false]);
  assert.deepEqual(calc('DIV', 'Int', '-32768', '-1'), [-32768, false]);
});

test('division by zero clears ENO and never crashes', () => {
  assert.deepEqual(calc('DIV', 'Int', '5', '0'), [0, false]);
  assert.deepEqual(calc('MOD', 'Int', '5', '0'), [0, false]);
  assert.deepEqual(calc('DIV', 'Real', '5.0', '0.0'), [Infinity, false]);
});

test('real arithmetic is single precision', () => {
  assert.deepEqual(calc('ADD', 'Real', '0.1', '0.2'), [Math.fround(Math.fround(0.1) + Math.fround(0.2)), true]);
});

test('boxes without power leave their output alone', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['MOVE', { IN: '9', OUT: '%MW10' }], ['COIL', '%Q0.0']]] });
  c.poke('%MW10', 'Int', 4);
  c.scan();
  assert.deepEqual([c.get('%MW10', 'Int'), c.lamp('0.0')], [4, false]);
  c.on('0.0');
  c.scan();
  assert.deepEqual([c.get('%MW10', 'Int'), c.lamp('0.0')], [9, true]);
});

test('an analog value scales to an engineering unit and back', () => {
  const c = start({ main: [
    [['NORM_X', { dataType: 'Int', MIN: '0', VALUE: '%IW64', MAX: '27648', OUT: '%MD10' }], ['SCALE_X', { dataType: 'Real', MIN: '-50.0', VALUE: '%MD10', MAX: '150.0', OUT: '%MD14' }]],
    [['SCALE_X', { dataType: 'Int', MIN: '0', VALUE: '%MD10', MAX: '27648', OUT: '%QW80' }]],
  ] });
  c.setAnalog(0, 13824);
  c.scan();
  assert.equal(c.get('%MD10', 'Real'), 0.5);
  assert.equal(c.get('%MD14', 'Real'), 50);
  assert.equal(c.analogOut(), 13824);
});

test('NORM_X with an empty range clears ENO', () => {
  const c = start({ main: [[['NORM_X', { dataType: 'Int', MIN: '5', VALUE: '5', MAX: '5', OUT: '%MD10' }], ['COIL', '%Q0.0']]] });
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});

test('an Int is widened when a DInt or Real box reads it', () => {
  const c = start({ tags: { Count: '%MW10 Int', Share: '%MD20 Real' }, main: [[['DIV', { dataType: 'Real', IN1: 'Count', IN2: '4.0', OUT: 'Share' }]]] });
  c.poke('%MW10', 'Int', -3);
  c.scan();
  assert.equal(c.get('%MD20', 'Real'), -0.75);
});

test('a scale result outside Int clears ENO', () => {
  const c = start({ main: [[['SCALE_X', { dataType: 'Int', MIN: '0', VALUE: '2.0', MAX: '30000', OUT: '%MW10' }], ['COIL', '%Q0.0']]] });
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});
