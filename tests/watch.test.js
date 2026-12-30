import assert from 'node:assert/strict';
import test from 'node:test';
import { look, modify, readValue } from '../src/core/watch.js';
import { project, start } from './helpers.js';

const p = project({
  tags: { In: '%I0.0', Lamp: '%Q0.0', Number: '%MW20 Int', Speed: '%MD24 Real', Pattern: '%MB30 Byte', Mark: '%M10.0' },
  main: [[['NO', 'In'], ['TON', { instance: 'Delay', PT: 'T#5s' }], ['COIL', 'Lamp']]],
});
const row = (operand, show = '') => ({ operand, show, value: '' });
const text = (c, operand, show) => { const l = look(row(operand, show), p, c); return l.error !== undefined ? `error: ${l.error}` : l.text; };

test('values are shown in their type or as asked', () => {
  const c = start(p);
  c.poke('Number', 'Int', -2);
  c.poke('Speed', 'Real', 1.5);
  c.poke('Pattern', 'Byte', 5);
  assert.equal(text(c, 'Number'), '-2');
  assert.equal(text(c, 'number', 'hex'), '16#FFFE');
  assert.equal(text(c, 'Number', 'bin'), '2#1111_1111_1111_1110');
  assert.equal(text(c, 'Speed'), '1.5');
  assert.equal(text(c, 'Pattern'), '16#05');
  assert.equal(text(c, 'Pattern', 'dec'), '5');
  assert.equal(text(c, 'Pattern', 'bin'), '2#0000_0101');
  assert.equal(text(c, 'In'), 'FALSE');
  assert.equal(text(c, '%MW20'), '-2');
  assert.equal(text(c, '%MD24', 'real'), '1.5');
  assert.equal(text(c, '%MD24', 'hex'), '16#3FC00000');
});

test('members of timers can be watched, and wrong operands say why', () => {
  const c = start(p);
  c.on('0.0');
  c.scans(101);
  assert.equal(text(c, 'Delay.ET'), 'T#1s10ms');
  assert.equal(text(c, 'Delay.Q'), 'FALSE');
  assert.match(text(c, 'Nothing'), /not defined/);
  assert.equal(text(c, ''), 'error: ');
  assert.match(text(c, '12'), /error/);
});

test('a new value is read in the type of the operand', () => {
  assert.equal(readValue('1', 'Bool').value, true);
  assert.equal(readValue('false', 'Bool').value, false);
  assert.equal(readValue('5s', 'Time').value, 5000);
  assert.equal(readValue('-7', 'Int').value, -7);
  assert.equal(readValue('16#FF', 'Byte').value, 255);
  assert.equal(readValue('3', 'Real').value, 3);
  assert.match(readValue('70000', 'Int').error, /fit/);
  assert.match(readValue('', 'Int').error, /value/);
});

test('modify writes once, and explains why it cannot write inputs and timers', () => {
  const c = start(p);
  assert.equal(modify(row('Number'), p, c, '12'), '');
  assert.equal(c.get('Number', 'Int'), 12);
  assert.equal(modify(row('Number', 'hex'), p, c, '16#10'), '');
  assert.equal(c.get('Number', 'Int'), 16);
  assert.equal(modify(row('Lamp'), p, c, '1'), '');
  assert.equal(c.get('Lamp'), true);
  c.scan();
  assert.equal(c.get('Lamp'), false, 'the program writes it again');
  assert.match(modify(row('In'), p, c, '1'), /Force/);
  assert.match(modify(row('Delay.Q'), p, c, '1'), /timer/);
  assert.match(modify(row('Number'), p, c, 'abc'), /./);
});

test('look tells which rows can be forced', () => {
  const c = start(p);
  assert.equal(look(row('In'), p, c).terminal, '%I0.0');
  assert.equal(look(row('%QW80'), p, c).terminal, '%QW80');
  assert.equal(look(row('Mark'), p, c).terminal, null);
});
