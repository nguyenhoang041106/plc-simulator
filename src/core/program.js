// The project a user edits: tags, blocks, networks, and the rungs in them.
//
// A rung is a series { id, items }. An item is an instruction, or
//   parallel: { branches: [series, ...] }  ways that split and join again
//   fork:     { branches: [series, ...] }  output branches, always the last item

import { INSTRUCTIONS, isInstruction } from './instructions.js';
import { isMachine } from './machines.js';
import { TYPES } from './types.js';

export const FORMAT = 1;
const uid = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

export const newSeries = (items = []) => ({ id: uid(), items });
export const newNetwork = () => ({ id: uid(), title: '', comment: '', rung: newSeries() });
export const isGroup = (item) => item.type === 'parallel' || item.type === 'fork';

function newBlock(kind, number, name) {
  return { id: uid(), kind, number, name, networks: [newNetwork()] };
}

export const newTrace = () => ({ signals: [], trigger: '', edge: 'rising', seconds: 10 });

export function newProject(name = 'New project') {
  return { format: FORMAT, name, about: '', cycleMs: 10, retainBytes: 0, clock: true, tags: [], io: {}, machine: '', exercise: '', watch: [], trace: newTrace(), blocks: [newBlock('OB', 1, 'Main')] };
}

export function newFc(project) {
  let number = 1;
  while (project.blocks.some((b) => b.kind === 'FC' && b.number === number)) number++;
  const block = newBlock('FC', number, `Function ${number}`);
  project.blocks.push(block);
  return block;
}

export function newStartup(project) {
  const found = project.blocks.find((b) => b.kind === 'OB' && b.number === 100);
  if (found) return found;
  const block = newBlock('OB', 100, 'Startup');
  project.blocks.splice(1, 0, block);
  return block;
}

export const blockLabel = (block) => `${block.kind}${block.number}`;

export function* itemsOf(series) {
  for (const item of series.items) {
    yield item;
    if (isGroup(item)) for (const branch of item.branches) yield* itemsOf(branch);
  }
}

export function* allItems(project) {
  for (const block of project.blocks) {
    for (const network of block.networks) for (const item of itemsOf(network.rung)) yield { block, network, item };
  }
}

export function nextInstanceName(project, kind) {
  const stem = kind === 'timer' ? 'Timer' : 'Counter';
  const used = new Set();
  for (const { item } of allItems(project)) if (item.instance) used.add(item.instance.toLowerCase());
  for (const tag of project.tags) used.add(tag.name.toLowerCase());
  let n = 1;
  while (used.has(`${stem}_${n}`.toLowerCase())) n++;
  return `${stem}_${n}`;
}

function defaults(item, project) {
  const def = INSTRUCTIONS[item.type];
  const args = {};
  for (const arg of def.args) args[arg.name] = item.args?.[arg.name] ?? '';
  const out = { id: item.id, type: item.type, args };
  if (def.types) out.dataType = def.types.includes(item.dataType) ? item.dataType : def.types[0];
  if (def.ops) out.op = def.ops.includes(item.op) ? item.op : def.ops[0];
  if (def.instance) out.instance = item.instance ?? (project ? nextInstanceName(project, def.instance) : '');
  if (item.type === 'CALL') out.fc = item.fc ?? '';
  return out;
}

export const makeItem = (type, project = null) => defaults({ id: uid(), type }, project);

export function retype(item, type, project = null) {
  const old = INSTRUCTIONS[item.type];
  const keep = old.instance === INSTRUCTIONS[type].instance ? item : { ...item, instance: undefined };
  const next = defaults({ ...keep, type }, project);
  for (const key of Object.keys(item)) delete item[key];
  Object.assign(item, next);
}

// Where an item sits: the series, the index, and the group around the series.
export function locate(network, id) {
  const search = (series, group) => {
    for (let index = 0; index < series.items.length; index++) {
      const item = series.items[index];
      if (item.id === id) return { series, index, item, group };
      if (isGroup(item)) for (const branch of item.branches) {
        const found = search(branch, item);
        if (found) return found;
      }
    }
    return null;
  };
  return search(network.rung, null);
}

// The series with this id and the groups around it, outermost first.
export function findSeries(network, id) {
  const search = (series, groups) => {
    if (series.id === id) return { series, groups };
    for (const item of series.items) if (isGroup(item)) for (const branch of item.branches) {
      const found = search(branch, [...groups, item]);
      if (found) return found;
    }
    return null;
  };
  return search(network.rung, []);
}

// Returns why nothing can go there, or null.
export function canInsert(network, seriesId, index) {
  const found = findSeries(network, seriesId);
  if (!found || index < 0 || index > found.series.items.length) return 'This place no longer exists.';
  if (index > 0 && found.series.items[index - 1].type === 'fork') return 'Nothing can follow an output branch.';
  return null;
}

export function insertItem(network, seriesId, index, item) {
  if (canInsert(network, seriesId, index)) return false;
  findSeries(network, seriesId).series.items.splice(index, 0, item);
  return true;
}

export function addParallel(network, seriesId, from, to) {
  const found = findSeries(network, seriesId);
  if (!found || from < 0 || to <= from || to > found.series.items.length) return null;
  const inside = found.series.items.slice(from, to);
  if (inside.some((i) => i.type === 'fork')) return null;
  const branch = newSeries();
  found.series.items.splice(from, to - from, { id: uid(), type: 'parallel', branches: [newSeries(inside), branch] });
  return branch.id;
}

export function addBranch(network, groupId) {
  const at = locate(network, groupId);
  if (!at || !isGroup(at.item)) return null;
  const branch = newSeries();
  at.item.branches.push(branch);
  return branch.id;
}

export function addOutputBranch(network, seriesId, index) {
  const found = findSeries(network, seriesId);
  if (!found || index < 0 || index > found.series.items.length || found.groups.some((g) => g.type === 'parallel')) return null;
  const { items } = found.series;
  if (index > 0 && items[index - 1].type === 'fork') return addBranch(network, items[index - 1].id);
  if (items[index]?.type === 'fork') return addBranch(network, items[index].id);
  const branch = newSeries();
  items.push({ id: uid(), type: 'fork', branches: [newSeries(items.splice(index)), branch] });
  return branch.id;
}

// A group with one branch left is just a piece of wire.
function tidy(network, group) {
  const at = locate(network, group.id);
  if (!at) return;
  if (group.branches.length === 1) at.series.items.splice(at.index, 1, ...group.branches[0].items);
  else if (group.branches.length === 0) at.series.items.splice(at.index, 1);
}

export function removeBranch(network, seriesId) {
  const found = findSeries(network, seriesId);
  const group = found?.groups.at(-1);
  if (!group) return false;
  group.branches.splice(group.branches.indexOf(found.series), 1);
  tidy(network, group);
  return true;
}

export function removeItem(network, id) {
  const at = locate(network, id);
  if (!at) return null;
  at.series.items.splice(at.index, 1);
  if (at.group && at.series.items.length === 0) removeBranch(network, at.series.id);
  return at.item;
}

export function moveItem(from, id, to, seriesId, index) {
  const at = locate(from, id);
  if (!at || canInsert(to, seriesId, index)) return false;
  if (at.item.type === 'fork') return false;
  if (from === to && isGroup(at.item) && findSeries(to, seriesId).groups.includes(at.item)) return false;
  if (from === to && at.series.id === seriesId && (index === at.index || index === at.index + 1)) return true;
  // The copy goes in first, so that closing an empty branch cannot take the target away.
  const marker = { ...at.item };
  insertItem(to, seriesId, index, marker);
  const goneId = uid();
  at.item.id = goneId;
  removeItem(from, goneId);
  return true;
}

export function copyOf(item) {
  const copy = structuredClone(item);
  const renew = (i) => {
    i.id = uid();
    if (isGroup(i)) for (const b of i.branches) { b.id = uid(); b.items.forEach(renew); }
  };
  renew(copy);
  return copy;
}

export function copyOfNetwork(network) {
  const { items } = network.rung;
  return { id: uid(), title: network.title, comment: network.comment, rung: newSeries(items.map(copyOf)) };
}

// Reading a saved file. Unknown fields are dropped, so a file can only hold
// what the editor itself could have written.
const text = (value, max = 200) => (value === undefined || value === null ? '' : String(value).slice(0, max));
const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const whole = (value, min, max, other) => (Number.isInteger(value) && value >= min && value <= max ? value : other);

function readTrace(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  return {
    signals: (Array.isArray(t.signals) ? t.signals : []).filter((s) => typeof s === 'string').slice(0, 16).map((s) => text(s)),
    trigger: text(t.trigger),
    edge: t.edge === 'falling' ? 'falling' : 'rising',
    seconds: whole(t.seconds, 1, 60, 10),
  };
}

export function readProject(json) {
  let raw;
  try { raw = JSON.parse(json); } catch { throw new Error('This file is not a project of this program.'); }
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks) || !Number.isInteger(raw.format)) throw new Error('This file is not a project of this program.');
  if (raw.format > FORMAT) throw new Error('This project was saved by a newer version of the program.');

  const ids = new Set();
  const id = (value) => {
    let out = typeof value === 'string' && /^\w{1,20}$/.test(value) && !ids.has(value) ? value : uid();
    while (ids.has(out)) out = uid();
    ids.add(out);
    return out;
  };
  const readSeries = (s, inParallel, depth) => {
    if (depth > 20) throw new Error('This project has branches nested too deeply.');
    const out = { id: id(s?.id), items: [] };
    for (const item of list(s?.items)) {
      if (isGroup(item)) {
        if (item.type === 'fork' && inParallel) continue;
        const branches = list(item.branches);
        if (branches.length < 2) continue;
        out.items.push({ id: id(item.id), type: item.type, branches: branches.map((b) => readSeries(b, inParallel || item.type === 'parallel', depth + 1)) });
        if (item.type === 'fork') break;
      } else {
        if (!isInstruction(item.type)) throw new Error(`This project uses an unknown instruction: ${text(item.type, 40)}.`);
        const args = {};
        for (const { name } of INSTRUCTIONS[item.type].args) args[name] = text(item.args?.[name]);
        out.items.push(defaults({ id: id(item.id), type: item.type, args, dataType: item.dataType, op: item.op, instance: text(item.instance, 60), fc: text(item.fc, 20) }));
      }
    }
    return out;
  };

  const blocks = [];
  for (const b of list(raw.blocks)) {
    const kind = b.kind === 'FC' ? 'FC' : 'OB';
    const number = whole(b.number, 1, 65535, 0);
    if (!number || (kind === 'OB' && number !== 1 && number !== 100) || blocks.some((o) => o.kind === kind && o.number === number)) continue;
    const networks = list(b.networks).map((n) => ({ id: id(n.id), title: text(n.title), comment: text(n.comment, 2000), rung: readSeries(n.rung, false, 0) }));
    blocks.push({ id: id(b.id), kind, number, name: text(b.name, 60), networks: networks.length ? networks : [newNetwork()] });
  }
  if (!blocks.some((b) => b.kind === 'OB' && b.number === 1)) throw new Error('This project has no main block OB1.');

  const io = {};
  for (const [address, entry] of Object.entries(raw.io && typeof raw.io === 'object' ? raw.io : {})) {
    if (/^[01]\.[0-7]$/.test(address) && entry && typeof entry === 'object') io[address] = { mode: entry.mode === 'button' ? 'button' : 'switch', nc: entry.nc === true };
  }
  return {
    format: FORMAT,
    name: text(raw.name, 80) || 'Project',
    about: text(raw.about, 4000),
    cycleMs: whole(raw.cycleMs, 1, 1000, 10),
    retainBytes: whole(raw.retainBytes, 0, 8192, 0),
    clock: raw.clock !== false,
    tags: list(raw.tags).map((t) => ({ name: text(t.name, 60), type: Object.hasOwn(TYPES, t.type) ? t.type : 'Bool', address: text(t.address, 20), comment: text(t.comment) })),
    io,
    machine: isMachine(raw.machine) ? raw.machine : '',
    exercise: text(raw.exercise, 40),
    watch: list(raw.watch).slice(0, 100).map((w) => ({ operand: text(w.operand), show: text(w.show, 10), value: text(w.value, 40) })),
    trace: readTrace(raw.trace),
    blocks,
  };
}

// The part of a project that the controller runs, without titles and comments.
export function programText(project) {
  const strip = (series) => series.items.map((i) => (isGroup(i) ? { t: i.type, b: i.branches.map(strip) } : { ...i, id: undefined }));
  return JSON.stringify([
    project.cycleMs, project.retainBytes, project.clock,
    project.tags.map((t) => [t.name, t.type, t.address]),
    project.blocks.map((b) => [b.kind, b.number, b.networks.map((n) => strip(n.rung))]),
  ]);
}

export const sameProgram = (a, b) => programText(a) === programText(b);
