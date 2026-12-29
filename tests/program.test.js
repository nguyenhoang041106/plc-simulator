import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBranch, addOutputBranch, addParallel, canInsert, insertItem, itemsOf, locate, makeItem, moveItem, newFc, newNetwork,
  newProject, nextInstanceName, readProject, removeBranch, removeItem, retype, sameProgram,
} from '../src/core/program.js';

// Short picture of a rung: NO[Start] {NO[a] | NC[b]} <COIL[x] / COIL[y]>
const show = (series) => series.items.map((i) => {
  if (i.type === 'parallel') return `{${i.branches.map(show).join(' | ')}}`;
  if (i.type === 'fork') return `<${i.branches.map(show).join(' / ')}>`;
  return `${i.type}[${i.args.operand ?? ''}]`;
}).join(' ');

function rung(...list) {
  const net = newNetwork();
  for (const [type, operand] of list) {
    const item = makeItem(type);
    item.args.operand = operand;
    assert.ok(insertItem(net, net.rung.id, net.rung.items.length, item));
  }
  return net;
}
const id = (net, n) => net.rung.items[n].id;

test('a new project has a cyclic block with one empty network', () => {
  const p = newProject('Test');
  assert.equal(p.blocks.length, 1);
  assert.deepEqual([p.blocks[0].kind, p.blocks[0].number], ['OB', 1]);
  assert.equal(p.blocks[0].networks.length, 1);
  assert.deepEqual(p.blocks[0].networks[0].rung.items, []);
});

test('functions get the next free number', () => {
  const p = newProject('Test');
  assert.equal(newFc(p).number, 1);
  assert.equal(newFc(p).number, 2);
  p.blocks.splice(1, 1);
  assert.equal(newFc(p).number, 1);
});

test('elements go in where asked', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const nc = makeItem('NC');
  nc.args.operand = 'b';
  insertItem(net, net.rung.id, 1, nc);
  assert.equal(show(net.rung), 'NO[a] NC[b] COIL[x]');
});

test('a parallel branch goes around one or several elements', () => {
  const net = rung(['NO', 'a'], ['NC', 'b'], ['COIL', 'x']);
  const branch = addParallel(net, net.rung.id, 0, 2);
  insertItem(net, branch, 0, makeItem('NO'));
  assert.equal(show(net.rung), '{NO[a] NC[b] | NO[]} COIL[x]');
  const third = addBranch(net, id(net, 0));
  insertItem(net, third, 0, makeItem('NC'));
  assert.equal(show(net.rung), '{NO[a] NC[b] | NO[] | NC[]} COIL[x]');
});

test('a parallel branch around nothing is refused', () => {
  const net = rung(['NO', 'a']);
  assert.equal(addParallel(net, net.rung.id, 1, 1), null);
  assert.equal(show(net.rung), 'NO[a]');
});

test('an output branch moves the rest of the rung into its first branch', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addOutputBranch(net, net.rung.id, 1);
  insertItem(net, branch, 0, makeItem('COIL'));
  assert.equal(show(net.rung), 'NO[a] <COIL[x] / COIL[]>');
  const again = addOutputBranch(net, net.rung.id, 1);
  insertItem(net, again, 0, makeItem('S'));
  assert.equal(show(net.rung), 'NO[a] <COIL[x] / COIL[] / S[]>');
});

test('nothing goes behind an output branch, and none starts inside a parallel branch', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  addOutputBranch(net, net.rung.id, 1);
  assert.match(canInsert(net, net.rung.id, 2), /output branch/);
  assert.equal(insertItem(net, net.rung.id, 2, makeItem('NO')), false);
  assert.equal(canInsert(net, net.rung.id, 1), null);
  const other = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addParallel(other, other.rung.id, 0, 1);
  assert.equal(addOutputBranch(other, branch, 0), null);
});

test('a parallel branch cannot include output branches', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  addOutputBranch(net, net.rung.id, 1);
  assert.equal(addParallel(net, net.rung.id, 0, 2), null);
});

test('removing the last element of a branch closes the branch', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addParallel(net, net.rung.id, 0, 1);
  const item = makeItem('NO');
  insertItem(net, branch, 0, item);
  removeItem(net, item.id);
  assert.equal(show(net.rung), 'NO[a] COIL[x]');
});

test('removing the first way of two keeps the other way in the rung', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const first = id(net, 0);
  const branch = addParallel(net, net.rung.id, 0, 1);
  insertItem(net, branch, 0, Object.assign(makeItem('NC'), { args: { operand: 'b' } }));
  removeItem(net, first);
  assert.equal(show(net.rung), 'NC[b] COIL[x]');
});

test('a whole branch can be removed', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addOutputBranch(net, net.rung.id, 1);
  insertItem(net, branch, 0, makeItem('S'));
  removeBranch(net, branch);
  assert.equal(show(net.rung), 'NO[a] COIL[x]');
});

test('moving keeps the element and its operand', () => {
  const net = rung(['NO', 'a'], ['NO', 'b'], ['COIL', 'x']);
  const a = id(net, 0);
  assert.ok(moveItem(net, a, net, net.rung.id, 2));
  assert.equal(show(net.rung), 'NO[b] NO[a] COIL[x]');
  assert.equal(net.rung.items[1].id, a);
});

test('moving out of a branch closes the branch even when the target sits in the same parallel', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addParallel(net, net.rung.id, 0, 1);
  const b = Object.assign(makeItem('NO'), { args: { operand: 'b' } });
  insertItem(net, branch, 0, b);
  const first = net.rung.items[0].branches[0].id;
  assert.ok(moveItem(net, b.id, net, first, 1));
  assert.equal(show(net.rung), 'NO[a] NO[b] COIL[x]');
});

test('a parallel cannot move into itself', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addParallel(net, net.rung.id, 0, 1);
  const before = JSON.stringify(net);
  assert.equal(moveItem(net, id(net, 0), net, branch, 0), false);
  assert.equal(JSON.stringify(net), before);
});

test('an element can move to another network', () => {
  const from = rung(['NO', 'a'], ['COIL', 'x']);
  const to = rung(['COIL', 'y']);
  assert.ok(moveItem(from, id(from, 0), to, to.rung.id, 0));
  assert.equal(show(from.rung), 'COIL[x]');
  assert.equal(show(to.rung), 'NO[a] COIL[y]');
});

test('changing the type keeps the operand where both have one', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  retype(net.rung.items[0], 'P');
  assert.deepEqual(net.rung.items[0].args, { operand: 'a', edge: '' });
  retype(net.rung.items[0], 'NC');
  assert.deepEqual(net.rung.items[0].args, { operand: 'a' });
});

test('locate and itemsOf see nested elements', () => {
  const net = rung(['NO', 'a'], ['COIL', 'x']);
  const branch = addParallel(net, net.rung.id, 0, 1);
  const b = makeItem('NC');
  insertItem(net, branch, 0, b);
  assert.equal(locate(net, b.id).series.id, branch);
  assert.deepEqual([...itemsOf(net.rung)].map((i) => i.type), ['parallel', 'NO', 'NC', 'COIL']);
  assert.equal(locate(net, 'nothing'), null);
});

test('timers and counters get a fresh name', () => {
  const p = newProject('Test');
  const net = p.blocks[0].networks[0];
  const t = makeItem('TON', p);
  assert.equal(t.instance, 'Timer_1');
  insertItem(net, net.rung.id, 0, t);
  assert.equal(nextInstanceName(p, 'timer'), 'Timer_2');
  assert.equal(makeItem('CTU', p).instance, 'Counter_1');
});

test('a saved project reads back the same', () => {
  const p = newProject('Test');
  const net = p.blocks[0].networks[0];
  insertItem(net, net.rung.id, 0, makeItem('TON', p));
  addOutputBranch(net, net.rung.id, 0);
  p.tags.push({ name: 'Start', type: 'Bool', address: '%I0.0', comment: '' });
  assert.deepEqual(readProject(JSON.stringify(p)), p);
});

test('a broken or foreign file is refused with a reason', () => {
  assert.throws(() => readProject('nonsense'), /not a project/);
  assert.throws(() => readProject('{"a":1}'), /not a project/);
  const p = newProject('Test');
  p.blocks[0].networks[0].rung.items.push({ id: 'z', type: 'LASER', args: {} });
  assert.throws(() => readProject(JSON.stringify(p)), /LASER/);
  assert.throws(() => readProject(JSON.stringify({ ...newProject('x'), format: 99 })), /newer/);
  const noMain = newProject('x');
  noMain.blocks = [];
  assert.throws(() => readProject(JSON.stringify(noMain)), /OB1/);
});

test('a file cannot smuggle in odd values', () => {
  const p = JSON.parse(JSON.stringify(newProject('Test')));
  p.name = 5;
  p.cycleMs = -3;
  p.tags = [{ name: 'a', type: 'Nope', address: 7 }, null];
  p.blocks[0].networks[0].rung.items = [{ type: 'NO', args: { operand: 12, extra: 'x' } }, { type: 'fork', branches: [{ items: [] }, { items: [] }] }, { type: 'NO' }];
  const read = readProject(JSON.stringify(p));
  assert.equal(typeof read.name, 'string');
  assert.equal(read.cycleMs, 10);
  assert.deepEqual(read.tags, [{ name: 'a', type: 'Bool', address: '7', comment: '' }]);
  const items = read.blocks[0].networks[0].rung.items;
  assert.deepEqual(items[0].args, { operand: '12' });
  assert.equal(items.at(-1).type, 'fork', 'nothing may follow an output branch');
  assert.ok(items.every((i) => i.id));
});

test('comments and titles do not make a program different', () => {
  const a = newProject('Test');
  const b = structuredClone(a);
  b.blocks[0].networks[0].title = 'New title';
  assert.ok(sameProgram(a, b));
  insertItem(b.blocks[0].networks[0], b.blocks[0].networks[0].rung.id, 0, makeItem('NO'));
  assert.ok(!sameProgram(a, b));
});
