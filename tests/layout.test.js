import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldsOf, layoutNetwork, sizeOf } from '../src/app/layout.js';
import { INSTRUCTIONS } from '../src/core/instructions.js';
import { EXAMPLES } from '../src/core/examples.js';
import { isGroup, itemsOf, makeItem, newNetwork, addParallel } from '../src/core/program.js';
import { network, or, out } from '../src/core/rungs.js';

const all = EXAMPLES.flatMap((e) => e.make().blocks.flatMap((b) => b.networks));
const at = (layout, item) => layout.elements.find((e) => e.item === item);

test('every element has a place, inside the drawing and clear of the others', () => {
  for (const net of all) {
    const l = layoutNetwork(net);
    const items = [...itemsOf(net.rung)].filter((i) => !isGroup(i));
    assert.equal(l.elements.length, items.length);
    for (const e of l.elements) {
      assert.ok(e.x >= 0 && e.x + e.w <= l.width && e.y - e.above >= 0 && e.y + e.below <= l.height, net.title);
      for (const o of l.elements) {
        if (o === e) continue;
        const apart = e.x + e.w <= o.x || o.x + o.w <= e.x || e.y + e.below <= o.y - o.above || o.y + o.below <= e.y - e.above;
        assert.ok(apart, `${net.title}: ${e.item.type} and ${o.item.type} overlap`);
      }
    }
  }
});

test('the wires connect every element to the left rail', () => {
  for (const net of all) {
    const l = layoutNetwork(net);
    const points = new Set([`${l.rail},${l.y}`]);
    const key = (x, y) => `${x},${y}`;
    for (let grown = true; grown;) {
      grown = false;
      const visit = (a, b) => { if (points.has(a) !== points.has(b)) { points.add(a); points.add(b); grown = true; } };
      for (const w of l.wires) visit(key(w.x1, w.y1), key(w.x2, w.y2));
      for (const e of l.elements) visit(key(e.x, e.y), key(e.x + e.w, e.y));
    }
    for (const e of l.elements) assert.ok(points.has(key(e.x, e.y)), `${net.title}: ${e.item.type} hangs in the air`);
    for (const w of l.wires) assert.ok(w.x1 === w.x2 || w.y1 === w.y2, 'wires run straight');
  }
});

test('a wire takes its power from the element in front of it', () => {
  const net = network([['NO', 'A'], or([['NO', 'B']], [['NO', 'C']]), ['COIL', 'D']]);
  const [a, par, d] = net.rung.items;
  const l = layoutNetwork(net);
  const into = (item) => l.wires.find((w) => w.y1 === w.y2 && w.x2 === at(l, item).x && w.y2 === at(l, item).y);
  assert.deepEqual(into(a).from, { series: net.rung.id });
  assert.deepEqual(into(d).from, { item: par.id });
  assert.deepEqual(into(par.branches[1].items[0]).from, { series: par.branches[1].id });
  const joined = l.wires.filter((w) => w.from.item === par.branches[1].items[0].id);
  assert.ok(joined.length >= 1, 'the end of the lower branch');
});

test('there is a slot in front of and behind every element', () => {
  const net = network([['NO', 'A'], or([['NO', 'B']], [['NO', 'C'], ['NO', 'E']]), ['COIL', 'D']]);
  const l = layoutNetwork(net);
  assert.equal(l.slots.length, 4 + 2 + 3);
  const top = l.slots.filter((s) => s.series === net.rung.id);
  assert.deepEqual(top.map((s) => s.index), [0, 1, 2, 3]);
  assert.ok(top.every((s, i) => i === 0 || s.x > top[i - 1].x));
});

test('no slot behind output branches', () => {
  const net = network([['NO', 'A'], out([['COIL', 'B']], [['COIL', 'C']])]);
  const l = layoutNetwork(net);
  assert.deepEqual(l.slots.filter((s) => s.series === net.rung.id).map((s) => s.index), [0, 1]);
});

test('coils at the end of a rung line up on the right', () => {
  const net = network([['NO', 'A'], out([['COIL', 'B']], [['NO', 'A'], ['NO', 'A'], ['COIL', 'C']])]);
  const l = layoutNetwork(net, { minWidth: 700 });
  const coils = l.elements.filter((e) => e.item.type === 'COIL');
  assert.equal(coils[0].x + coils[0].w, coils[1].x + coils[1].w);
  assert.ok(l.width >= 700);
});

test('an empty rung and an empty branch still have a slot', () => {
  const empty = layoutNetwork(newNetwork());
  assert.equal(empty.slots.length, 1);
  assert.ok(empty.height > 30);
  const net = network([['NO', 'A'], ['COIL', 'B']]);
  const branch = addParallel(net, net.rung.id, 0, 1);
  assert.ok(layoutNetwork(net).slots.some((s) => s.series === branch));
});

test('long names get more room', () => {
  const w = (name) => layoutNetwork(network([['NO', name], ['COIL', 'B']])).elements[0].w;
  assert.ok(w('Conveyor running') > w('A'));
  assert.ok(w('x'.repeat(60)) < 240, 'within reason');
});

test('every operand has a field inside the room of its element', () => {
  for (const type of Object.keys(INSTRUCTIONS)) {
    const item = makeItem(type);
    const size = sizeOf(item);
    const fields = fieldsOf(item, size);
    const extra = Number(Boolean(INSTRUCTIONS[type].instance)) + Number(type === 'CALL');
    assert.equal(fields.length, INSTRUCTIONS[type].args.length + extra, type);
    for (const f of fields) {
      assert.ok(f.w > 40, `${type} ${f.arg.name} is ${f.w} wide`);
      assert.ok(f.y + f.h <= size.below + 2 && f.y >= -size.above - 4, `${type} ${f.arg.name}`);
      for (const o of fields) if (o !== f) assert.ok(f.y + f.h <= o.y || o.y + o.h <= f.y || f.x + f.w <= o.x || o.x + o.w <= f.x, `${type}: ${f.arg.name} covers ${o.arg.name}`);
    }
  }
});
