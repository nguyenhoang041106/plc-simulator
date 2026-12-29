// Turns a project into a program the controller can run, or explains why not.
// The result shares nothing with the project, so later edits change nothing
// in a controller that is already loaded.

import { INSTRUCTIONS, argType, canEndRung } from './instructions.js';
import { addressText, checkTagName, fitsSize, parseAddress, resolveOperand } from './operand.js';
import { allItems, blockLabel, isGroup, programText } from './program.js';
import { TYPES } from './types.js';

// What a CPU 1214C has on board, plus one analog output board.
const TERMINALS = {
  I: { bits: 14, analog: [64, 67], text: 'Inputs on board are %I0.0 to %I1.5, %IW64 and %IW66.' },
  Q: { bits: 10, analog: [80, 81], text: 'Outputs on board are %Q0.0 to %Q1.1 and %QW80.' },
};

const refText = (r) => addressText({ area: r.area, byte: r.byte, bit: r.bit, size: { 1: 'X', 8: 'B', 16: 'W', 32: 'D' }[TYPES[r.type].bits] });

export function compile(project) {
  const messages = [];
  const say = (level, text, at = {}) => messages.push({ level, text, ...at });

  project.tags.forEach((tag, index) => {
    const wrong = checkTagName(tag.name, project.tags.slice(0, index));
    const address = parseAddress(tag.address);
    const at = { tag: index, where: 'Tag table' };
    if (wrong) say('error', wrong, at);
    if (!address) say('error', `Tag ${tag.name || index + 1} has no valid address${tag.address ? `: ${tag.address}` : ''}.`, at);
    else if (!fitsSize(address, tag.type)) say('error', `Tag ${tag.name}: ${addressText(address)} does not have the size of ${tag.type}.`, at);
  });

  // Timers and counters come into being by being used.
  const instances = {};
  const users = new Map();
  for (const { block, network, item } of allItems(project)) {
    const kind = INSTRUCTIONS[item.type]?.instance;
    if (!kind) continue;
    const at = place(block, network, item, 'instance');
    const name = item.instance.trim();
    const wrong = name ? checkTagName(name, []) : `This ${kind} needs a name.`;
    if (wrong) { say('error', wrong, at); continue; }
    if (project.tags.some((t) => t.name.toLowerCase() === name.toLowerCase())) { say('error', `${name} is the name of a tag, so the ${kind} needs another one.`, at); continue; }
    const first = users.get(name.toLowerCase());
    if (!first) {
      users.set(name.toLowerCase(), { name, kind, count: 1, at });
      instances[name] = kind;
    } else if (first.kind !== kind) say('error', `${name} is used as a timer and as a counter.`, at);
    else first.count++;
  }
  for (const { name, kind, count, at } of users.values()) {
    if (count > 1) say('warning', `The ${kind} ${name} is used by ${count} boxes. They disturb each other.`, at);
  }

  const context = { tags: project.tags, instances };
  const writes = [];
  const edges = new Map();
  const calls = new Map(project.blocks.map((b) => [blockLabel(b), []]));

  function argument(item, arg, at) {
    const text = item.args[arg.name];
    if (!text.trim() && arg.optional) return null;
    const want = argType(item, arg);
    const here = { ...at, arg: arg.name };
    const ref = resolveOperand(text, context, want, arg.dir === 'in' ? 'in' : 'out');
    if (ref.error) {
      const more = ref.undefinedTag ? { undefinedTag: ref.undefinedTag, wantType: want, direction: arg.dir } : {};
      const pin = arg.name === 'operand' ? '' : arg.name === 'edge' ? 'Edge memory bit: ' : `${arg.name}: `;
      say('error', pin + ref.error, { ...here, ...more });
      return null;
    }
    if (arg.dir === 'edge') {
      if (ref.area !== 'M') { say('error', `${text} cannot remember an edge. Use a bit of memory (M).`, here); return null; }
      const key = refText(ref);
      if (!edges.has(key)) edges.set(key, []);
      edges.get(key).push(here);
    } else if (arg.dir === 'out') writes.push({ ref, coil: item.type, at: here });
    checkTerminal(ref, here);
    return ref;
  }

  function checkTerminal(ref, at) {
    const board = TERMINALS[ref.area];
    if (!board || ref.kind !== 'memory') return;
    const last = ref.byte + Math.ceil(TYPES[ref.type].bits / 8) - 1;
    const digital = ref.type === 'Bool' ? ref.byte * 8 + ref.bit < board.bits : last <= 1;
    const analog = ref.byte >= board.analog[0] && last <= board.analog[1];
    if (!digital && !analog) say('warning', `${refText(ref)} has no terminal on this controller. ${board.text}`, at);
  }

  function compileSeries(series, block, network, mustEnd) {
    const nodes = [];
    series.items.forEach((item, index) => {
      const at = place(block, network, item);
      const last = index === series.items.length - 1;
      if (isGroup(item)) {
        for (const branch of item.branches) {
          if (!branch.items.length) say('error', item.type === 'fork' ? 'This output branch is empty.' : 'This parallel branch is empty, which would bridge the elements beside it.', { ...at, item: branch.id });
        }
        if (item.type === 'parallel' && last && mustEnd) say('error', 'The rung must end in a coil or a box behind the parallel branch.', at);
        nodes.push({ id: item.id, type: item.type, branches: item.branches.map((b) => ({ id: b.id, nodes: compileSeries(b, block, network, item.type === 'fork') })) });
        return;
      }
      if (last && mustEnd && !canEndRung(item.type)) say('error', 'The rung must end in a coil or a box.', at);
      const refs = {};
      for (const arg of INSTRUCTIONS[item.type].args) refs[arg.name] = argument(item, arg, at);
      const node = { id: item.id, type: item.type, refs, dataType: item.dataType, op: item.op };
      if (item.instance) node.instance = users.get(item.instance.trim().toLowerCase())?.name;
      if (item.type === 'CALL') {
        node.fc = item.fc;
        if (!item.fc) say('error', 'Choose the function to call.', { ...at, arg: 'fc' });
        else if (!project.blocks.some((b) => b.kind === 'FC' && blockLabel(b) === item.fc)) say('error', `${item.fc} does not exist.`, { ...at, arg: 'fc' });
        else calls.get(blockLabel(block)).push(item.fc);
      }
      nodes.push(node);
    });
    return nodes;
  }

  const blocks = {};
  for (const block of project.blocks) {
    blocks[blockLabel(block)] = {
      label: blockLabel(block),
      networks: block.networks.map((n, i) => ({ id: n.id, number: i + 1, rung: { id: n.rung.id, nodes: compileSeries(n.rung, block, n, true) } })),
    };
  }

  checkWrites();
  checkCalls();

  const order = { error: 0, warning: 1 };
  messages.sort((a, b) => order[a.level] - order[b.level]);
  const ok = !messages.some((m) => m.level === 'error');
  const program = ok ? { cycleMs: project.cycleMs, retainBytes: project.retainBytes, clock: project.clock, tags: structuredClone(project.tags), instances, blocks, text: programText(project) } : null;
  return { ok, messages, program };

  function checkWrites() {
    const range = (r) => { const start = r.byte * 8 + (r.type === 'Bool' ? r.bit : 0); return [start, start + TYPES[r.type].bits]; };
    const byAddress = new Map();
    for (const w of writes) {
      const key = refText(w.ref);
      if (!byAddress.has(key)) byAddress.set(key, []);
      byAddress.get(key).push(w);
      if (project.clock && w.ref.area === 'M' && w.ref.byte <= 1) say('warning', `${key} belongs to the clock and system bytes %MB0 and %MB1, which the controller writes itself.`, w.at);
    }
    for (const [key, list] of byAddress) {
      const coils = list.filter((w) => w.coil === 'COIL' || w.coil === 'NCOIL');
      const others = list.filter((w) => ['S', 'R', 'SR', 'RS'].includes(w.coil));
      if (coils.length > 1) say('warning', `${key} is written by ${coils.length} coils. Only the last one counts.`, coils[1].at);
      else if (coils.length && others.length) say('warning', `${key} is written by a coil and by set or reset. The coil overwrites the stored state in every scan.`, others[0].at);
    }
    const keys = [...byAddress.values()].map((l) => l[0]);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
      const [a, b] = [keys[i], keys[j]];
      if (a.ref.area !== b.ref.area) continue;
      const [a0, a1] = range(a.ref);
      const [b0, b1] = range(b.ref);
      if (a0 < b1 && b0 < a1) say('warning', `${refText(a.ref)} and ${refText(b.ref)} overlap in memory: writing one changes the other.`, b.at);
    }
    for (const [key, list] of edges) {
      if (list.length > 1) say('warning', `The edge memory bit ${key} is used more than once, so the later edges are lost.`, list[1]);
      const { byte, bit } = parseAddress(key);
      const bitAt = byte * 8 + bit;
      const writer = writes.find((w) => w.ref.area === 'M' && range(w.ref)[0] <= bitAt && bitAt < range(w.ref)[1]);
      if (writer) say('warning', `The edge memory bit ${key} is also written elsewhere, which disturbs the edge.`, writer.at);
    }
  }

  function checkCalls() {
    const reached = new Set();
    const looped = new Set();
    const walk = (label, path) => {
      if (path.includes(label)) { path.slice(path.indexOf(label)).forEach((l) => looped.add(l)); return; }
      if (reached.has(label)) return;
      for (const next of calls.get(label) ?? []) walk(next, [...path, label]);
      reached.add(label);
    };
    for (const b of project.blocks) walk(blockLabel(b), []);
    if (looped.size) say('error', `${[...looped].join(' and ')} calls itself. A function cannot be inside its own call.`, { block: project.blocks.find((b) => looped.has(blockLabel(b))).id, where: [...looped][0] });
    const called = new Set([...calls.values()].flat());
    for (const b of project.blocks) {
      if (b.kind === 'FC' && !called.has(blockLabel(b))) say('warning', `${blockLabel(b)} is never called, so its networks do not run.`, { block: b.id, where: blockLabel(b) });
    }
  }

  function place(block, network, item, arg) {
    const at = { block: block.id, where: `${blockLabel(block)}, network ${block.networks.indexOf(network) + 1}`, network: network.id, item: item.id };
    return arg ? { ...at, arg } : at;
  }
}
