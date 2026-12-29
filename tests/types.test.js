import test from 'node:test';
import assert from 'node:assert/strict';
import { TYPES, canConvert, convert, formatTime, formatValue, parseConstant, wrap } from '../src/core/types.js';

test('integers wrap at their size', () => {
  assert.equal(wrap('Int', 32768), -32768);
  assert.equal(wrap('Int', -32769), 32767);
  assert.equal(wrap('DInt', 2147483648), -2147483648);
  assert.equal(wrap('Byte', 256), 0);
  assert.equal(wrap('Word', -1), 65535);
  assert.equal(wrap('Time', 2147483648), -2147483648);
});

test('a real keeps single precision', () => {
  assert.equal(wrap('Real', 0.1), Math.fround(0.1));
  assert.notEqual(wrap('Real', 0.1), 0.1);
});

test('time constants are read in all usual spellings', () => {
  const ms = (text) => parseConstant(text)?.value;
  assert.equal(ms('T#5s'), 5000);
  assert.equal(ms('t#1m30s'), 90000);
  assert.equal(ms('TIME#1h2m3s4ms'), 3723004);
  assert.equal(ms('T#1.5s'), 1500);
  assert.equal(ms('T#500ms'), 500);
  assert.equal(ms('T#1d'), 86400000);
  assert.equal(ms('T#1m_30s'), 90000);
  assert.equal(ms('T#-2s'), -2000);
  assert.equal(parseConstant('T#5s').type, 'Time');
  for (const bad of ['T#', 'T#5', 'T#s', 'T#5s3m', 'T#5x', 'T#25d', 'T#']) assert.equal(parseConstant(bad), null, bad);
});

test('number constants carry a type or leave it open', () => {
  assert.deepEqual(parseConstant('10'), { type: 'number', value: 10 });
  assert.deepEqual(parseConstant('-5'), { type: 'number', value: -5 });
  assert.deepEqual(parseConstant('3.5'), { type: 'Real', value: 3.5 });
  assert.deepEqual(parseConstant('1.5e3'), { type: 'Real', value: 1500 });
  assert.deepEqual(parseConstant('16#FF'), { type: 'bits', value: 255 });
  assert.deepEqual(parseConstant('2#1010_0001'), { type: 'bits', value: 161 });
  assert.deepEqual(parseConstant('TRUE'), { type: 'Bool', value: true });
  assert.deepEqual(parseConstant('false'), { type: 'Bool', value: false });
  for (const bad of ['', 'abc', '16#', '16#G', '2#2', '1.2.3', '--4']) assert.equal(parseConstant(bad), null, bad);
});

test('values are shown the way a watch table shows them', () => {
  assert.equal(formatTime(0), 'T#0ms');
  assert.equal(formatTime(5000), 'T#5s');
  assert.equal(formatTime(3723004), 'T#1h2m3s4ms');
  assert.equal(formatTime(-1500), 'T#-1s500ms');
  assert.equal(formatValue('Bool', true), 'TRUE');
  assert.equal(formatValue('Word', 255), '16#00FF');
  assert.equal(formatValue('Byte', 10), '16#0A');
  assert.equal(formatValue('Int', -7), '-7');
  assert.equal(formatValue('Real', 2), '2.0');
  assert.equal(formatValue('Real', wrap('Real', 0.1)), '0.1');
  assert.equal(formatValue('Real', Infinity), 'Inf');
  assert.equal(formatValue('Real', NaN), 'NaN');
});

test('every shown value reads back as the same value', () => {
  for (const [type, value] of [['Time', 3723004], ['Time', -1500], ['Word', 65535], ['Int', -32768], ['Real', wrap('Real', 1234.567)]]) {
    assert.equal(wrap(type, parseConstant(formatValue(type, value)).value), value);
  }
});

test('only conversions that lose nothing are automatic', () => {
  assert.ok(canConvert('Int', 'Real'));
  assert.ok(canConvert('Int', 'DInt'));
  assert.ok(canConvert('Byte', 'Word'));
  assert.ok(canConvert('Int', 'Int'));
  assert.ok(!canConvert('Real', 'Int'));
  assert.ok(!canConvert('DInt', 'Int'));
  assert.ok(!canConvert('Bool', 'Int'));
  assert.ok(!canConvert('Int', 'Time'));
});

test('a word read as an integer keeps its bits', () => {
  assert.equal(convert(65535, 'Word', 'Int'), -1);
  assert.equal(convert(-1, 'Int', 'Word'), 65535);
  assert.equal(convert(7, 'Int', 'Real'), 7);
});

test('sizes match the controller', () => {
  assert.deepEqual(Object.entries(TYPES).map(([k, t]) => [k, t.bits]), [['Bool', 1], ['Byte', 8], ['Word', 16], ['DWord', 32], ['Int', 16], ['DInt', 32], ['Real', 32], ['Time', 32]]);
});
