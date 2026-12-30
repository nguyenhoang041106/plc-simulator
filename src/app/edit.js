// What the editor does to a project, without any drawing.
//
// A cursor is { network, series, from, to }: a stretch of elements in one
// series. With from === to it is a caret between two elements.

import { INSTRUCTIONS } from '../core/instructions.js';
import { MEMBERS, addressText, checkTagName, nextFreeAddress, parseAddress } from '../core/operand.js';
import {
  addBranch, addOutputBranch, addParallel, allItems, copyOf, findSeries, insertItem, isGroup,
  itemsOf, locate, nextInstanceName, removeBranch, removeItem,
} from '../core/program.js';
import { canConvert } from '../core/types.js';

const caretAt = (network, series, index) => ({ network: network.id, series, from: index, to: index });
const isRange = (c) => c.from !== c.to;

export function selected(network, cursor) {
  const found = findSeries(network, cursor.series);
  return found ? found.series.items.slice(cursor.from, cursor.to) : [];
}

export function insert(network, cursor, item) {
  const found = findSeries(network, cursor.series);
  if (!found) return null;
  let index = Math.min(cursor.to, found.series.items.length);
  if (index > 0 && found.series.items[index - 1].type === 'fork') index--;
  if (!insertItem(network, cursor.series, index, item)) return null;
  return { network: network.id, series: cursor.series, from: index, to: index + 1 };
}

// Leaves the caret where the removed elements were, or as close as possible
// if their branch is gone.
export function remove(network, cursor) {
  const found = findSeries(network, cursor.series);
  if (!found) return null;
  const { series, groups } = found;
  if (!isRange(cursor) && (series.items.length || !groups.length)) return null;
  const places = [[series.id, cursor.from]];
  for (const g of [...groups].reverse()) {
    const at = locate(network, g.id);
    places.push([at.series.id, at.index]);
  }
  if (isRange(cursor)) for (const item of series.items.slice(cursor.from, cursor.to)) removeItem(network, item.id);
  else removeBranch(network, series.id);
  for (const [id, index] of places) {
    const left = findSeries(network, id);
    if (left && (left.series.items.length || id === network.rung.id)) return caretAt(network, id, Math.min(index, left.series.items.length));
  }
  return caretAt(network, network.rung.id, 0);
}

export function branch(network, cursor) {
  const found = findSeries(network, cursor.series);
  if (!found) return null;
  const around = found.groups.at(-1);
  const whole = !isRange(cursor) || (cursor.from === 0 && cursor.to === found.series.items.length);
  const id = around?.type === 'parallel' && whole
    ? addBranch(network, around.id)
    : addParallel(network, cursor.series, cursor.from, cursor.to);
  return id && caretAt(network, id, 0);
}

export function outputBranch(network, cursor) {
  const found = findSeries(network, cursor.series);
  if (!found) return null;
  const { items } = found.series;
  let index = cursor.to;
  if (index === items.length && index > 0) index = isRange(cursor) ? cursor.from : index - 1;
  const around = found.groups.at(-1);
  const id = index === 0 && around?.type === 'fork' ? addBranch(network, around.id) : addOutputBranch(network, cursor.series, index);
  return id && caretAt(network, id, 0);
}

// The smallest stretch of one series that holds both elements.
export function between(network, a, b) {
  const path = (id) => {
    const out = [];
    for (let at = locate(network, id); at; at = at.group && locate(network, at.group.id)) out.push([at.series.id, at.index]);
    return out;
  };
  const [pa, pb] = [path(a), path(b)];
  for (const [series, i] of pa) {
    const other = pb.find(([s]) => s === series);
    if (other) return { network: network.id, series, from: Math.min(i, other[1]), to: Math.max(i, other[1]) + 1 };
  }
  return null;
}

export const copy = (network, cursor) => structuredClone(selected(network, cursor));

export function renewInstances(project, items) {
  for (const item of items) {
    if (isGroup(item)) for (const b of item.branches) renewInstances(project, b.items);
    else if (item.instance) item.instance = nextInstanceName(project, INSTRUCTIONS[item.type].instance);
  }
}

export function paste(project, network, cursor, clip) {
  let c = cursor;
  let first = null;
  for (const item of clip.map(copyOf)) {
    // One after the other, so that each new name sees the ones before it.
    const instances = isGroup(item) ? [...itemsOf({ items: [item] })].filter((i) => i.instance) : item.instance ? [item] : [];
    instances.forEach((i) => { i.instance = `\u0000${i.id}`; });
    const next = insert(network, c, item);
    if (!next) return null;
    renewInstances(project, [item]);
    first ??= next;
    c = next;
  }
  return first && { ...first, to: c.to };
}

const same = (a, b) => a.trim().replace(/^"([^"]*)"$/, '$1').toLowerCase() === b.toLowerCase();

export function renameTag(project, index, name) {
  const old = project.tags[index].name;
  project.tags[index].name = name;
  if (!old || project.tags.some((t, i) => i !== index && same(t.name, old))) return;
  for (const { item } of allItems(project)) {
    for (const key of Object.keys(item.args ?? {})) if (same(item.args[key], old)) item.args[key] = name;
  }
  renameWatched(project, (text) => (same(text, old) ? name : text));
}

function renameWatched(project, renamed) {
  for (const w of project.watch) w.operand = renamed(w.operand);
  project.trace.signals = project.trace.signals.map(renamed);
  project.trace.trigger = renamed(project.trace.trigger);
}

export function renameInstance(project, item, name) {
  const old = item.instance;
  item.instance = name;
  if (!old || [...allItems(project)].some(({ item: i }) => i.instance && same(i.instance, old))) return;
  const renamed = (text) => {
    const dot = text.lastIndexOf('.');
    return dot > 0 && same(text.slice(0, dot), old) ? name + text.slice(dot) : text;
  };
  for (const { item: i } of allItems(project)) for (const key of Object.keys(i.args ?? {})) i.args[key] = renamed(i.args[key]);
  renameWatched(project, renamed);
}

// Bits that are read become inputs, bits that are written outputs, as long as
// the controller has free terminals. Everything else goes into memory.
function addressFor(project, type, direction) {
  const area = type !== 'Bool' ? 'M' : { in: 'I', out: 'Q' }[direction] ?? 'M';
  const address = nextFreeAddress(area, type, project.tags);
  const { byte, bit } = parseAddress(address);
  const terminals = { I: 14, Q: 10 }[area];
  return terminals && byte * 8 + bit >= terminals ? nextFreeAddress('M', type, project.tags) : address;
}

export function defineTag(project, name, type, direction) {
  const tag = { name: name.trim(), type, address: addressFor(project, type, direction), comment: '' };
  project.tags.push(tag);
  return tag;
}

const READABLE = { timer: ['Q', 'ET'], counter: ['QU', 'QD', 'CV'] };

export function suggest(project, text, want, direction) {
  const query = text.trim().toLowerCase();
  const out = [];
  const offer = (name, note) => { if (name.toLowerCase().includes(query)) out.push({ text: name, note }); };
  for (const tag of project.tags) {
    const address = parseAddress(tag.address);
    if (!tag.name || !address) continue;
    if (direction !== 'in' && address.area === 'I') continue;
    if (direction === 'edge' && address.area !== 'M') continue;
    if (direction === 'out' ? canConvert(want, tag.type) : canConvert(tag.type, want)) offer(tag.name, `${tag.address} ${tag.type}`);
  }
  const instances = new Map();
  for (const { item } of allItems(project)) if (item.instance) instances.set(item.instance, INSTRUCTIONS[item.type].instance);
  if (direction === 'in') {
    for (const [name, kind] of instances) {
      for (const member of READABLE[kind]) if (canConvert(MEMBERS[kind][member], want)) offer(`${name}.${member}`, `${kind}, ${MEMBERS[kind][member]}`);
    }
  }
  const name = text.trim();
  if (name && !checkTagName(name, project.tags) && ![...instances.keys()].some((i) => same(i, name))) {
    out.push({ text: name, define: true, address: addressFor(project, want, direction), type: want });
  }
  return out;
}

// Arrow keys. Returns the next cursor, or null at the edge of the network.
export function step(network, layout, cursor, direction) {
  const found = findSeries(network, cursor.series);
  if (!found) return null;
  const { series, groups } = found;
  const pick = (id, from, to = from) => ({ network: network.id, series: id, from, to });
  const closed = (s) => s.items.at(-1)?.type === 'fork';

  if (direction === 'right' || direction === 'left') {
    const right = direction === 'right';
    if (isRange(cursor)) {
      const index = right ? cursor.to : cursor.from;
      return right && index === series.items.length && closed(series) ? null : pick(series.id, index);
    }
    const next = series.items[right ? cursor.from : cursor.from - 1];
    if (next && !isGroup(next)) return pick(series.id, right ? cursor.from : cursor.from - 1, right ? cursor.from + 1 : cursor.from);
    if (next) {
      const first = next.branches[0];
      return pick(first.id, right ? 0 : first.items.length - Number(closed(first)));
    }
    const group = groups.at(-1);
    if (!group || (right && group.type === 'fork')) return null;
    const at = locate(network, group.id);
    return pick(at.series.id, right ? at.index + 1 : at.index);
  }

  const stops = [
    ...layout.slots.map((s) => ({ x: s.x, y: s.y, cursor: pick(s.series, s.index) })),
    ...layout.elements.map((e) => ({ x: e.x + e.w / 2, y: e.y, cursor: pick(e.series, e.index, e.index + 1) })),
  ];
  const here = stops.find((s) => s.cursor.series === cursor.series && s.cursor.from === cursor.from && s.cursor.to === cursor.to)
    ?? stops.find((s) => s.cursor.series === cursor.series);
  if (!here) return null;
  const down = direction === 'down';
  let best = null;
  for (const s of stops) {
    const dy = down ? s.y - here.y : here.y - s.y;
    if (dy <= 0) continue;
    const score = dy + Math.abs(s.x - here.x) * 0.5;
    if (!best || score < best.score) best = { score, cursor: s.cursor };
  }
  return best?.cursor ?? null;
}

export class History {
  constructor(project) {
    this.project = project;
    this.past = [];
    this.future = [];
  }

  // Works on a copy, so a change that fails halfway leaves nothing behind.
  change(edit) {
    const draft = structuredClone(this.project);
    const result = edit(draft);
    if (JSON.stringify(draft) !== JSON.stringify(this.project)) {
      this.past.push(this.project);
      if (this.past.length > 200) this.past.shift();
      this.future = [];
      this.project = draft;
    }
    return result;
  }

  undo() { return this.swap(this.past, this.future); }
  redo() { return this.swap(this.future, this.past); }

  swap(from, to) {
    if (!from.length) return false;
    to.push(this.project);
    this.project = from.pop();
    return true;
  }
}

export function tidyOperand(project, raw, want) {
  const text = raw.trim();
  const tag = project.tags.find((t) => same(text, t.name));
  if (tag) return tag.name;
  const address = parseAddress(text);
  if (address) return addressText(address);
  const joined = text.replace(/\s+/g, '');
  if (want === 'Time' && /^-?(\d+(\.\d+)?(ms|[dhms]))+$/i.test(joined)) return `T#${joined}`;
  if (/^(true|false)$/i.test(text)) return text.toUpperCase();
  return text;
}

// Everything the program names, in the order it stands there.
export function allArgs(project) {
  const all = new Set();
  for (const { item } of allItems(project)) for (const a of Object.values(item.args ?? {})) if (a.trim()) all.add(a.trim());
  return [...all];
}

// The inputs and outputs the program works with, by the names it uses.
export function terminalNames(project) {
  const address = (text) => parseAddress(project.tags.find((t) => same(text, t.name))?.address ?? text);
  const names = allArgs(project).filter((a) => ['I', 'Q'].includes(address(a)?.area));
  const place = (a) => { const at = address(a); return `${at.area}${String(at.byte).padStart(5, '0')}${at.bit ?? 0}`; };
  return names.sort((a, b) => place(a).localeCompare(place(b)));
}

export function usedTerminals(project) {
  const used = new Set();
  const add = (text) => {
    const a = parseAddress(text ?? '');
    if (a && a.area !== 'M') used.add(addressText(a));
  };
  project.tags.forEach((t) => add(t.address));
  for (const { item } of allItems(project)) Object.values(item.args ?? {}).forEach(add);
  return used;
}
