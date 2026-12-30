import test from 'node:test';
import assert from 'node:assert/strict';
import * as edit from '../src/app/edit.js';
import { layoutNetwork } from '../src/app/layout.js';
import { itemsOf, makeItem, newProject } from '../src/core/program.js';
import { network, or, out } from '../src/core/rungs.js';

const types = (net) => { const f = (s) => s.items.map((i) => (i.branches ? `${i.type}(${i.branches.map(f).join('|')})` : i.args.operand || i.type)).join(' '); return f(net.rung); };
const caret = (net, index, series = net.rung.id) => ({ network: net.id, series, from: index, to: index });
const range = (net, from, to, series = net.rung.id) => ({ network: net.id, series, from, to });
const contact = (name) => { const i = makeItem('NO'); i.args.operand = name; return i; };

test('inserting puts the element at the caret and selects it', () => {
  const net = network([['NO', 'A'], ['COIL', 'C']]);
  const c = edit.insert(net, caret(net, 1), contact('B'));
  assert.equal(types(net), 'A B C');
  assert.deepEqual(c, range(net, 1, 2));
  edit.insert(net, c, contact('D'));
  assert.equal(types(net), 'A B D C', 'with a selection it goes behind it');
});

test('inserting behind output branches goes in front of them', () => {
  const net = network([['NO', 'A'], out([['COIL', 'B']], [['COIL', 'C']])]);
  assert.ok(edit.insert(net, caret(net, 2), contact('X')));
  assert.equal(types(net), 'A X fork(B|C)');
});

test('deleting a range, one element, and an empty branch', () => {
  const net = network([['NO', 'A'], ['NO', 'B'], ['COIL', 'C']]);
  assert.deepEqual(edit.remove(net, range(net, 0, 2)), caret(net, 0));
  assert.equal(types(net), 'C');
  const two = network([['NO', 'A'], ['COIL', 'C']]);
  const c = edit.branch(two, range(two, 0, 1));
  assert.match(types(two), /parallel\(A\|\)/);
  const back = edit.remove(two, c);
  assert.equal(types(two), 'A C');
  assert.ok(back.series === two.rung.id);
});

test('deleting the last element of a branch closes the branch and keeps a valid caret', () => {
  const net = network([or([['NO', 'A']], [['NO', 'B']]), ['COIL', 'C']]);
  const branch = net.rung.items[0].branches[1];
  const c = edit.remove(net, range(net, 0, 1, branch.id));
  assert.equal(types(net), 'A C');
  assert.equal(c.series, net.rung.id);
  assert.ok(c.from >= 0 && c.from <= 2);
});

test('a parallel branch bridges the selection, a second one joins the same group', () => {
  const net = network([['NO', 'A'], ['NO', 'B'], ['COIL', 'C']]);
  let c = edit.branch(net, range(net, 0, 2));
  c = edit.insert(net, c, contact('X'));
  assert.equal(types(net), 'parallel(A B|X) C');
  c = edit.branch(net, c);
  edit.insert(net, c, contact('Y'));
  assert.equal(types(net), 'parallel(A B|X|Y) C');
  assert.equal(edit.branch(net, caret(net, 0)), null, 'nothing to bridge');
});

test('an output branch opens at the caret or behind the selection', () => {
  const net = network([['NO', 'A'], ['COIL', 'B']]);
  let c = edit.outputBranch(net, range(net, 0, 1));
  c = edit.insert(net, c, contact('C'));
  assert.equal(types(net), 'A fork(B|C)');
  c = edit.outputBranch(net, c);
  edit.insert(net, c, contact('D'));
  assert.equal(types(net), 'A fork(B|C|D)', 'asked for on the last element of a branch: one more beside it');
});

test('an output branch asked for on an output adds one beside it', () => {
  const net = network([['NO', 'A'], ['COIL', 'B']]);
  const c = edit.outputBranch(net, range(net, 1, 2));
  assert.equal(types(net), 'A fork(B|)');
  assert.ok(c);
});

test('the range between two elements in different branches covers the group', () => {
  const net = network([['NO', 'A'], or([['NO', 'B']], [['NO', 'C'], ['NO', 'D']]), ['COIL', 'E']]);
  const [a, par] = net.rung.items;
  assert.deepEqual(edit.between(net, a.id, par.branches[1].items[1].id), range(net, 0, 2));
  assert.deepEqual(edit.between(net, par.branches[1].items[1].id, par.branches[1].items[0].id), range(net, 0, 2, par.branches[1].id));
  assert.deepEqual(edit.between(net, par.branches[0].items[0].id, par.branches[1].items[0].id), range(net, 1, 2));
});

test('copies get new timer names, also when pasted twice', () => {
  const p = newProject();
  const net = network([['NO', 'A'], ['TON', { instance: 'Timer_1', PT: 'T#1s' }], ['COIL', 'B']]);
  p.blocks[0].networks = [net];
  const clip = edit.copy(net, range(net, 1, 2));
  const c = edit.paste(p, net, caret(net, 2), clip);
  edit.paste(p, net, c, clip);
  assert.deepEqual([...itemsOf(net.rung)].filter((i) => i.instance).map((i) => i.instance), ['Timer_1', 'Timer_2', 'Timer_3']);
  assert.equal(new Set([...itemsOf(net.rung)].map((i) => i.id)).size, 5);
});

test('renaming a tag renames its uses, in any letter case', () => {
  const p = newProject();
  p.tags = [{ name: 'Pump', type: 'Bool', address: '%Q0.0', comment: '' }];
  p.blocks[0].networks = [network([['NO', 'pump'], ['NO', 'Pump 2'], ['COIL', 'Pump']])];
  edit.renameTag(p, 0, 'Pump main');
  assert.equal(p.tags[0].name, 'Pump main');
  assert.equal(types(p.blocks[0].networks[0]), 'Pump main Pump 2 Pump main');
  edit.renameTag(p, 0, 'PUMP MAIN');
  assert.equal(types(p.blocks[0].networks[0]), 'PUMP MAIN Pump 2 PUMP MAIN');
});

test('renaming one of two tags with the same name leaves the uses alone', () => {
  const p = newProject();
  p.tags = [{ name: 'Pump', type: 'Bool', address: '%Q0.0', comment: '' }, { name: 'pump', type: 'Bool', address: '%Q0.1', comment: '' }];
  p.blocks[0].networks = [network([['NO', 'Pump'], ['COIL', 'pump']])];
  edit.renameTag(p, 1, 'Pump 2');
  assert.equal(p.tags[1].name, 'Pump 2');
  assert.equal(types(p.blocks[0].networks[0]), 'Pump pump');
});

test('renaming a timer renames Timer.Q as well', () => {
  const p = newProject();
  const net = network([['NO', 'T.Q'], ['TON', { instance: 'T', PT: 'T#1s', ET: 'T.ET' }], ['COIL', 'B']]);
  p.blocks[0].networks = [net];
  edit.renameInstance(p, net.rung.items[1], 'Delay');
  assert.equal(net.rung.items[1].instance, 'Delay');
  assert.equal(net.rung.items[0].args.operand, 'Delay.Q');
});

test('a name that another timer also uses keeps its references', () => {
  const p = newProject();
  const net = network([['NO', 'T.Q'], ['TON', { instance: 'T', PT: 'T#1s' }], ['TON', { instance: 'T', PT: 'T#1s' }], ['COIL', 'B']]);
  p.blocks[0].networks = [net];
  edit.renameInstance(p, net.rung.items[2], 'Delay');
  assert.equal(net.rung.items[0].args.operand, 'T.Q');
});

test('a new tag gets a fitting free address', () => {
  const p = newProject();
  edit.defineTag(p, 'Start', 'Bool', 'in');
  edit.defineTag(p, 'Motor', 'Bool', 'out');
  edit.defineTag(p, 'Edge', 'Bool', 'edge');
  edit.defineTag(p, 'Count', 'Int', 'out');
  edit.defineTag(p, 'Speed', 'Real', 'in');
  assert.deepEqual(p.tags.map((t) => t.address), ['%I0.0', '%Q0.0', '%M2.0', '%MW4', '%MD6']);
});

test('suggestions fit the type and the direction', () => {
  const p = newProject();
  p.tags = [['Start', 'Bool', '%I0.0'], ['Motor', 'Bool', '%Q0.0'], ['Count', 'Int', '%MW10'], ['Level', 'Real', '%MD20']].map(([name, type, address]) => ({ name, type, address, comment: '' }));
  p.blocks[0].networks = [network([['NO', 'Start'], ['TON', { instance: 'Delay', PT: 'T#1s' }], ['COIL', 'Motor']])];
  const names = (text, want, dir) => edit.suggest(p, text, want, dir).map((s) => s.text);
  assert.deepEqual(names('', 'Bool', 'in').slice(0, 3), ['Start', 'Motor', 'Delay.Q']);
  assert.ok(!names('', 'Bool', 'out').includes('Start'), 'inputs cannot be written');
  assert.deepEqual(names('', 'Real', 'in').slice(0, 2), ['Count', 'Level'], 'an Int fits where a Real is read');
  assert.deepEqual(names('', 'Int', 'out'), ['Count', 'Level']);
  assert.deepEqual(names('mot', 'Bool', 'in'), ['Motor', 'mot'], 'the last one would be a new tag');
  const fresh = edit.suggest(p, 'Valve', 'Bool', 'out');
  assert.deepEqual(fresh.at(-1), { text: 'Valve', define: true, address: '%Q0.1', type: 'Bool' });
  assert.ok(!edit.suggest(p, 'Motor', 'Bool', 'out').some((s) => s.define));
  assert.ok(!edit.suggest(p, '%Q0.5', 'Bool', 'out').some((s) => s.define));
});

test('the arrow keys walk along the rung, into branches and out again', () => {
  const net = network([['NO', 'A'], or([['NO', 'B']], [['NO', 'C']]), ['COIL', 'D']]);
  const l = layoutNetwork(net);
  let c = caret(net, 0);
  const seen = [];
  for (let i = 0; i < 12 && c; i++) { seen.push(c.from === c.to ? '.' : net.rung.id === c.series ? 'top' : 'in'); c = edit.step(net, l, c, 'right'); }
  assert.deepEqual(seen, ['.', 'top', '.', '.', 'in', '.', '.', 'top', '.']);
  const inB = range(net, 0, 1, net.rung.items[1].branches[0].id);
  const inC = edit.step(net, l, inB, 'down');
  assert.equal(inC.series, net.rung.items[1].branches[1].id);
  assert.equal(edit.step(net, l, inC, 'up').series, inB.series);
  assert.equal(edit.step(net, l, inC, 'down'), null, 'the next network is up to the caller');
});

test('undo and redo', () => {
  const p = newProject();
  const h = new edit.History(p);
  h.change((q) => { q.name = 'One'; });
  h.change((q) => { q.name = 'Two'; });
  h.change(() => {});
  assert.equal(h.project.name, 'Two');
  assert.ok(h.undo());
  assert.equal(h.project.name, 'One');
  assert.ok(h.redo());
  assert.equal(h.project.name, 'Two');
  assert.ok(!h.redo());
  h.undo();
  h.undo();
  assert.equal(h.project.name, 'New project');
  assert.ok(!h.undo());
  h.change((q) => { q.name = 'Three'; });
  assert.ok(!h.redo(), 'a new change ends the redo line');
});

test('typed operands are put into their usual form', () => {
  const p = newProject();
  p.tags = [{ name: 'q1', type: 'Bool', address: '%Q0.1', comment: '' }];
  assert.equal(edit.tidyOperand(p, ' i0.3 ', 'Bool'), '%I0.3');
  assert.equal(edit.tidyOperand(p, 'mw10', 'Int'), '%MW10');
  assert.equal(edit.tidyOperand(p, '5s', 'Time'), 'T#5s');
  assert.equal(edit.tidyOperand(p, '1m30s', 'Time'), 'T#1m30s');
  assert.equal(edit.tidyOperand(p, '500 ms', 'Time'), 'T#500ms');
  assert.equal(edit.tidyOperand(p, '5s', 'Bool'), '5s');
  assert.equal(edit.tidyOperand(p, 'Q1', 'Bool'), 'q1', 'the spelling of the tag table');
  assert.equal(edit.tidyOperand(p, 'true', 'Bool'), 'TRUE');
});

test('the terminals a project uses', () => {
  const p = newProject();
  p.tags = [{ name: 'Start', type: 'Bool', address: '%I0.4', comment: '' }];
  p.blocks[0].networks = [network([['NO', '%I0.0'], ['CMP', { IN1: '%IW64', IN2: '5' }], ['COIL', '%Q0.2']])];
  assert.deepEqual([...edit.usedTerminals(p)].sort(), ['%I0.0', '%I0.4', '%IW64', '%Q0.2']);
});
