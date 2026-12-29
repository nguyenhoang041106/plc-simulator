import test from 'node:test';
import assert from 'node:assert/strict';
import { Memory } from '../src/core/memory.js';

test('a word lies in memory with its high byte first', () => {
  const m = new Memory(16);
  m.write('Word', 10, 0, 0x1234);
  assert.equal(m.read('Byte', 10, 0), 0x12);
  assert.equal(m.read('Byte', 11, 0), 0x34);
});

test('MW10 and M11.0 share the same bits', () => {
  const m = new Memory(16);
  m.write('Bool', 11, 0, true);
  assert.equal(m.read('Int', 10, 0), 1);
  m.write('Int', 10, 0, 256);
  assert.equal(m.read('Bool', 10, 0), true);
  assert.equal(m.read('Bool', 11, 0), false);
});

test('writing one bit leaves its neighbours alone', () => {
  const m = new Memory(4);
  m.write('Byte', 1, 0, 0b10100101);
  m.write('Bool', 1, 2, false);
  m.write('Bool', 1, 1, true);
  assert.equal(m.read('Byte', 1, 0), 0b10100011);
});

test('all types survive a round trip', () => {
  const m = new Memory(8);
  for (const [type, value] of [['Int', -300], ['DInt', -70000], ['Real', Math.fround(3.14)], ['Time', 5000], ['Word', 65535], ['DWord', 4294967295]]) {
    m.write(type, 2, 0, value);
    assert.equal(m.read(type, 2, 0), value, type);
  }
});

test('clear can keep the first bytes', () => {
  const m = new Memory(8);
  for (let i = 0; i < 8; i++) m.write('Byte', i, 0, 9);
  m.clear(4);
  assert.deepEqual([...m.bytes], [9, 9, 9, 9, 0, 0, 0, 0]);
  m.clear();
  assert.deepEqual([...m.bytes], [0, 0, 0, 0, 0, 0, 0, 0]);
});

test('one memory can take over the bytes of another', () => {
  const a = new Memory(4);
  const b = new Memory(4);
  a.write('DInt', 0, 0, 123456);
  b.copyFrom(a);
  a.write('DInt', 0, 0, 0);
  assert.equal(b.read('DInt', 0, 0), 123456);
});
