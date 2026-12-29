import test from 'node:test';
import assert from 'node:assert/strict';
import { addressText, checkTagName, defaultType, nextFreeAddress, parseAddress, resolveOperand } from '../src/core/operand.js';

const tags = [
  { name: 'Start', type: 'Bool', address: '%I0.0' },
  { name: 'Speed', type: 'Int', address: '%MW10' },
  { name: 'Level', type: 'Real', address: '%MD20' },
];
const instances = { Delay: 'timer', Parts: 'counter' };
const resolve = (text, want) => resolveOperand(text, { tags, instances }, want);

test('addresses are read with and without the percent sign', () => {
  assert.deepEqual(parseAddress('%I0.3'), { area: 'I', size: 'X', byte: 0, bit: 3 });
  assert.deepEqual(parseAddress('q1.1'), { area: 'Q', size: 'X', byte: 1, bit: 1 });
  assert.deepEqual(parseAddress('%MW10'), { area: 'M', size: 'W', byte: 10, bit: 0 });
  assert.deepEqual(parseAddress('MB3'), { area: 'M', size: 'B', byte: 3, bit: 0 });
  assert.deepEqual(parseAddress('%ID1000'), { area: 'I', size: 'D', byte: 1000, bit: 0 });
});

test('addresses outside the controller are refused', () => {
  for (const bad of ['%I0.8', '%M8192.0', '%MW8191', '%MD8189', '%I1024.0', '%T1', '%M5', '%MW1.2', '%X0.0', 'M']) assert.equal(parseAddress(bad), null, bad);
  assert.ok(parseAddress('%MW8190'));
  assert.ok(parseAddress('%IW1022'));
});

test('an address prints in one normal form', () => {
  for (const text of ['%I0.3', '%MB3', '%MW10', '%MD20']) assert.equal(addressText(parseAddress(text)), text);
});

test('a tag name leads to its address and type', () => {
  assert.deepEqual(resolve('Start', 'Bool'), { kind: 'memory', area: 'I', byte: 0, bit: 0, type: 'Bool', want: 'Bool', tag: 'Start' });
  assert.equal(resolve('"start"', 'Bool').tag, 'Start');
  assert.equal(resolve('Speed', 'Int').byte, 10);
});

test('a plain address takes the type the instruction wants when the size fits', () => {
  assert.equal(resolve('%MW10', 'Int').type, 'Int');
  assert.equal(resolve('%MD20', 'Real').type, 'Real');
  assert.equal(resolve('%MD20', 'Time').type, 'Time');
  assert.match(resolve('%MD20', 'Int').error, /32 bits/);
  assert.match(resolve('%MW10', 'Bool').error, /Bool/);
});

test('constants adapt to the instruction or are refused', () => {
  assert.deepEqual(resolve('10', 'Int'), { kind: 'constant', type: 'Int', value: 10 });
  assert.deepEqual(resolve('10', 'Real'), { kind: 'constant', type: 'Real', value: 10 });
  assert.deepEqual(resolve('16#FFFF', 'Int'), { kind: 'constant', type: 'Int', value: -1 });
  assert.match(resolve('40000', 'Int').error, /-32768 to 32767/);
  assert.match(resolve('2.5', 'Int').error, /Int/);
  assert.match(resolve('5', 'Time').error, /T#/);
  assert.match(resolve('T#5s', 'Int').error, /Int/);
  assert.match(resolve('1', 'Bool').error, /TRUE/);
});

test('timer and counter members can be read by name', () => {
  assert.deepEqual(resolve('Delay.Q', 'Bool'), { kind: 'member', instance: 'Delay', member: 'Q', type: 'Bool', want: 'Bool' });
  assert.equal(resolve('Delay.ET', 'Time').type, 'Time');
  assert.equal(resolve('Parts.CV', 'Int').type, 'Int');
  assert.match(resolve('Delay.CV', 'Int').error, /no member CV/);
  assert.match(resolve('Other.Q', 'Bool').error, /not defined/);
});

test('an unknown name says so and is marked, so the editor can offer to define it', () => {
  const r = resolve('Pump', 'Bool');
  assert.match(r.error, /not defined/);
  assert.equal(r.undefinedTag, 'Pump');
  assert.match(resolve('', 'Bool').error, /missing/);
});

test('a tag of another type is only accepted when nothing is lost', () => {
  assert.equal(resolve('Speed', 'Real').type, 'Int');
  assert.match(resolve('Level', 'Int').error, /Real/);
});

test('a target is checked in the other direction', () => {
  const target = (text, want) => resolveOperand(text, { tags, instances }, want, 'out');
  assert.equal(target('Level', 'Int').type, 'Real');
  assert.match(target('Speed', 'Real').error, /Int/);
  assert.match(target('10', 'Int').error, /constant/);
  assert.match(target('Start', 'Bool').error, /input/i);
  assert.match(target('Delay.ET', 'Time').error, /written/);
});

test('tag names follow a few rules', () => {
  assert.equal(checkTagName('Motor on', []), null);
  assert.match(checkTagName('', []), /name/);
  assert.match(checkTagName('Q0.1', []), /address/);
  assert.match(checkTagName('T#5s', []), /./);
  assert.match(checkTagName('start', tags), /already/);
  assert.match(checkTagName('a.b', []), /dot/);
  assert.match(checkTagName('TRUE', []), /./);
  assert.match(checkTagName('12', []), /./);
});

test('the default type follows the size', () => {
  assert.equal(defaultType(parseAddress('%I0.0')), 'Bool');
  assert.equal(defaultType(parseAddress('%IW64')), 'Int');
  assert.equal(defaultType(parseAddress('%MD0')), 'DInt');
});

test('the next free address skips used bits and words', () => {
  assert.equal(nextFreeAddress('M', 'Bool', tags), '%M2.0');
  assert.equal(nextFreeAddress('I', 'Bool', tags), '%I0.1');
  assert.equal(nextFreeAddress('M', 'Int', [...tags, { name: 'x', type: 'Bool', address: '%M2.0' }]), '%MW4');
  assert.equal(nextFreeAddress('M', 'Int', [{ name: 'x', type: 'Real', address: '%MD2' }]), '%MW6');
});
