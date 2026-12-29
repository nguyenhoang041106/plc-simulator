import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/core/compile.js';
import { messages, project } from './helpers.js';
import { or, out } from '../src/core/rungs.js';
import { addParallel } from '../src/core/program.js';

const errors = (main, more) => messages(project({ main, ...more }));
const warnings = (main, more) => messages(project({ main, ...more }), 'warning');
const some = (list, pattern) => assert.ok(list.some((t) => pattern.test(t)), `${pattern} not in ${JSON.stringify(list)}`);

test('a sound program compiles without a word', () => {
  const r = compile(project({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']], []] }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.messages, []);
});

test('a message says where it is', () => {
  const p = project({ main: [[], [['NO', ''], ['COIL', '%Q0.0']]] });
  const { ok, program, messages: [m] } = compile(p);
  assert.equal(ok, false);
  assert.equal(program, null);
  assert.deepEqual({ ...m, text: '' }, { level: 'error', text: '', block: p.blocks[0].id, where: 'OB1, network 2', network: p.blocks[0].networks[1].id, item: p.blocks[0].networks[1].rung.items[0].id, arg: 'operand' });
});

test('missing and wrong operands', () => {
  some(errors([[['NO', ''], ['COIL', '%Q0.0']]]), /missing/);
  some(errors([[['NO', 'Pump'], ['COIL', '%Q0.0']]]), /Pump is not defined/);
  some(errors([[['NO', '%MW10'], ['COIL', '%Q0.0']]]), /Bool/);
  some(errors([[['NO', '%I0.0'], ['COIL', '%I0.1']]]), /input/);
  some(errors([[['NO', '%I0.0'], ['TON', { instance: 'T', PT: '5' }]]]), /T#/);
  assert.deepEqual(errors([[['NO', '%I0.0'], ['TON', { instance: 'T', PT: 'T#5s' }]]]), [], 'ET may stay empty');
});

test('an undefined name is passed on so it can be defined', () => {
  const { messages: [m] } = compile(project({ main: [[['NO', '%I0.0'], ['COIL', 'Pump']]] }));
  assert.deepEqual([m.undefinedTag, m.wantType, m.direction], ['Pump', 'Bool', 'out']);
});

test('a rung must end in a coil or a box', () => {
  some(errors([[['NO', '%I0.0']]]), /end/);
  some(errors([[['NO', '%I0.0'], out([['COIL', '%Q0.0']], [['NO', '%I0.1']])]]), /end/);
  some(errors([[['NO', '%I0.0'], ['P_TRIG', { edge: '%M10.0' }]]]), /end/);
  some(errors([[or([['COIL', '%Q0.0']], [['COIL', '%Q0.1']])]]), /end/);
});

test('an empty branch is refused', () => {
  const p = project({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']]] });
  const net = p.blocks[0].networks[0];
  addParallel(net, net.rung.id, 0, 1);
  some(messages(p), /empty/);
});

test('edge bits: memory only, and each used once', () => {
  some(errors([[['P', { operand: '%I0.0', edge: '%I0.1' }], ['COIL', '%Q0.0']]]), /./);
  some(errors([[['P', { operand: '%I0.0', edge: '%Q0.1' }], ['COIL', '%Q0.0']]]), /memory/);
  some(warnings([[['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.0']], [['N', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.1']]]), /%M10\.0.*more than once/);
  some(warnings([[['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%M10.0']]]), /%M10\.0/);
});

test('two coils on one bit are pointed out, set and reset pairs are not', () => {
  some(warnings([[['NO', '%I0.0'], ['COIL', '%Q0.0']], [['NO', '%I0.1'], ['COIL', '%Q0.0']]]), /%Q0\.0.*2 coils/);
  some(warnings([[['NO', '%I0.0'], ['COIL', '%Q0.0']], [['NO', '%I0.1'], ['S', '%Q0.0']]]), /%Q0\.0/);
  assert.deepEqual(warnings([[['NO', '%I0.0'], ['S', '%Q0.0']], [['NO', '%I0.1'], ['R', '%Q0.0']]]), []);
});

test('coils on one bit are found through tag and address', () => {
  some(warnings([[['NO', '%I0.0'], ['COIL', 'Motor']], [['NO', '%I0.1'], ['COIL', '%Q0.0']]], { tags: { Motor: '%Q0.0' } }), /%Q0\.0/);
});

test('a bit inside a word that is written elsewhere is pointed out', () => {
  some(warnings([[['MOVE', { IN: '5', OUT: '%MW10' }]], [['NO', '%I0.0'], ['COIL', '%M11.3']]]), /overlap/);
  assert.deepEqual(warnings([[['MOVE', { IN: '5', OUT: '%MW10' }]], [['NO', '%I0.0'], ['COIL', '%M12.0']]]), []);
});

test('writing the clock or system byte is pointed out', () => {
  some(warnings([[['NO', '%I0.0'], ['COIL', '%M0.3']]]), /clock/);
  some(warnings([[['MOVE', { IN: '5', OUT: '%MW0' }]]]), /clock/);
  assert.deepEqual(warnings([[['NO', '%I0.0'], ['COIL', '%M0.3']]], { clock: false }), []);
});

test('terminals the controller does not have are pointed out', () => {
  some(warnings([[['NO', '%I2.0'], ['COIL', '%Q0.0']]]), /%I2\.0/);
  some(warnings([[['NO', '%I0.0'], ['COIL', '%Q1.2']]]), /%Q1\.2/);
  assert.deepEqual(warnings([[['NO', '%I1.5'], ['COIL', '%Q1.1']], [['MOVE', { IN: '%IW66', OUT: '%QW80' }]]]), []);
});

test('timer names: needed, unique by kind, not equal to a tag', () => {
  some(errors([[['NO', '%I0.0'], ['TON', { instance: '', PT: 'T#1s' }]]]), /name/);
  some(errors([[['NO', '%I0.0'], ['TON', { instance: 'X', PT: 'T#1s' }], ['CTU', { instance: 'x', PV: '1' }]]]), /timer and as a counter/);
  some(errors([[['NO', '%I0.0'], ['TON', { instance: 'Motor', PT: 'T#1s' }]]], { tags: { Motor: '%Q0.0' } }), /tag/);
  some(warnings([[['NO', '%I0.0'], ['TON', { instance: 'X', PT: 'T#1s' }]], [['NO', '%I0.1'], ['TON', { instance: 'X', PT: 'T#1s' }]]]), /2 boxes/);
});

test('calls: the function must exist and must not call itself', () => {
  some(errors([[['CALL', { fc: '' }]]]), /choose/i);
  some(errors([[['CALL', { fc: 'FC9' }]]]), /FC9/);
  some(errors([[['CALL', { fc: 'FC1' }]]], { fcs: [[[['CALL', { fc: 'FC2' }]]], [[['CALL', { fc: 'FC1' }]]]] }), /calls itself/);
  some(warnings([[]], { fcs: [[[['NO', '%I0.0'], ['COIL', '%Q0.0']]]] }), /FC1 is never called/);
});

test('the tag table is checked too', () => {
  const p = project({ main: [[]], tags: { A: '%M10.0', B: '%MW12 Real', C: 'xyz' } });
  p.tags.push({ name: 'a', type: 'Bool', address: '%M10.1' }, { name: '', type: 'Bool', address: '%M10.2' });
  const list = messages(p);
  some(list, /B.*%MW12.*Real/);
  some(list, /C.*address/);
  some(list, /already used/);
  some(list, /needs a name/);
  assert.equal(compile(p).messages.find((m) => /already used/.test(m.text)).tag, 3);
});
