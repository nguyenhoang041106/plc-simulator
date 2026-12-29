// Works out where everything in a network is drawn. No drawing here, so the
// geometry can be tested without a browser.
//
// The power runs along horizontal wires. Each element knows its place on the
// wire (x, w, y) and how much room it takes above and below it.

import { INSTRUCTIONS } from '../core/instructions.js';
import { isGroup } from '../core/program.js';

export const GAP = 26;
export const ROW = 32;
export const RAIL = 14;
const CHAR = 6.7;

const textWidth = (text, min, max) => Math.min(max, Math.max(min, Math.ceil(String(text ?? '').length * CHAR) + 8));

// Pins of a box besides the power pins: inputs on the left, outputs on the right.
export function boxPins(item) {
  const args = INSTRUCTIONS[item.type].args.filter((a) => !a.above && !a.below);
  return { left: args.filter((a) => a.dir !== 'out'), right: args.filter((a) => a.dir === 'out') };
}

export function sizeOf(item) {
  const def = INSTRUCTIONS[item.type];
  if (def.shape === 'box') {
    const { left, right } = boxPins(item);
    const room = (pins) => (pins.length ? Math.max(...pins.map((p) => textWidth(item.args[p.name], 58, 150) + 8)) : 0);
    const body = Math.max(92, textWidth(def.label, 60, 120), item.type === 'CALL' ? 116 : 0);
    const top = def.instance || def.args.some((a) => a.above);
    const [l, r] = [room(left), room(right)];
    const name = def.instance ? textWidth(item.instance, 0, 200) : top ? textWidth(item.args.operand, 0, 200) : 0;
    const side = Math.max(0, Math.ceil((name - body) / 2));
    const low = def.args.some((a) => a.below);
    return {
      left: Math.max(l, side), body, w: Math.max(l, side) + body + Math.max(r, side),
      above: top ? 64 : 46, below: 18 + ROW * Math.max(left.length, right.length) + (low ? 24 : 0),
    };
  }
  if (def.shape === 'compare') return { w: Math.max(textWidth(item.args.IN1, 84, 170), textWidth(item.args.IN2, 84, 170)), above: 46, below: 46 };
  const names = def.args.map((a) => item.args[a.name]);
  return { w: Math.max(62, ...names.map((n) => textWidth(n, 62, 190))), above: def.args.length ? 44 : 24, below: def.args.some((a) => a.name === 'edge') ? 48 : 34 };
}

// First pass: how big is a series or a group? Second pass: where does it go?
function measure(series, sizes) {
  let w = GAP;
  let above = 22;
  let below = 18;
  for (const item of series.items) {
    let size;
    if (isGroup(item)) {
      const branches = item.branches.map((b) => measure(b, sizes));
      let down = branches[0].below;
      const offsets = [0];
      for (let i = 1; i < branches.length; i++) {
        down += branches[i].above;
        offsets.push(down);
        down += branches[i].below;
      }
      size = { w: Math.max(...branches.map((b) => b.w)), above: branches[0].above, below: down, offsets };
    } else size = sizeOf(item);
    sizes.set(item.id, size);
    w += size.w + (item.type === 'fork' ? 0 : GAP);
    above = Math.max(above, size.above);
    below = Math.max(below, size.below);
  }
  if (!series.items.length) w = 74;
  sizes.set(series.id, { w, above, below });
  return { w, above, below };
}

const isCoil = (item) => !isGroup(item) && INSTRUCTIONS[item.type].shape === 'coil';

export function layoutNetwork(network, { minWidth = 0 } = {}) {
  const sizes = new Map();
  const total = measure(network.rung, sizes);
  const width = Math.max(minWidth, RAIL + total.w + 12);
  const y0 = total.above + 6;
  const out = { width, height: total.above + total.below + 10, rail: RAIL, y: y0, elements: [], wires: [], slots: [], groups: [], series: [] };

  // end is where a series that joins again has to arrive; an open end stops
  // behind its last element. edge is the right edge for output coils.
  function place(series, x, y, end, edge) {
    let from = { series: series.id };
    let px = x;
    const wire = (x2) => { if (x2 > px) out.wires.push({ x1: px, y1: y, x2, y2: y, from }); px = x2; };
    const start = x;
    series.items.forEach((item, index) => {
      const size = sizes.get(item.id);
      let at = px + GAP;
      const last = index === series.items.length - 1;
      if (last && end === null && isCoil(item)) at = Math.max(at, edge - size.w);
      out.slots.push({ series: series.id, index, x: at - GAP / 2, y });
      wire(at);
      if (isGroup(item)) {
        const right = at + size.w;
        const bottom = y + size.offsets.at(-1);
        out.groups.push({ item, x: at, y, w: size.w, bottom });
        out.wires.push({ x1: at, y1: y, x2: at, y2: bottom, from, joints: size.offsets.map((o) => y + o) });
        item.branches.forEach((b, i) => place(b, at, y + size.offsets[i], item.type === 'parallel' ? right : null, edge));
        from = { item: item.id };
        if (item.type === 'parallel') out.wires.push({ x1: right, y1: y, x2: right, y2: bottom, from, joints: size.offsets.map((o) => y + o) });
        px = right;
      } else {
        out.elements.push({ item, series: series.id, index, x: at, y, ...size });
        from = { item: item.id };
        px = at + size.w;
      }
    });
    const tail = series.items.at(-1);
    if (tail?.type !== 'fork') {
      out.slots.push({ series: series.id, index: series.items.length, x: px + (series.items.length ? GAP / 2 : 37), y });
      if (end !== null) wire(end);
      else if (!tail) wire(px + 60);
    }
    out.series.push({ id: series.id, x: start, y, empty: !tail });
  }
  place(network.rung, RAIL, y0, null, width - 12 - GAP);
  // Vertical wires meet the branches at every joint, so they are cut there.
  out.wires = out.wires.flatMap((w) => (w.joints
    ? w.joints.slice(1).map((y2, i) => ({ x1: w.x1, y1: w.joints[i], x2: w.x2, y2, from: w.from }))
    : [w]));
  return out;
}

// Where the operands of an element are written, relative to its left end on
// the wire. The drawing and the text box for typing both use this.
export function fieldsOf(item, size) {
  const def = INSTRUCTIONS[item.type];
  const field = (arg, x, y, w, anchor) => ({ arg, x, y, w, h: 26, anchor });
  if (def.shape === 'box') {
    const { left, right } = boxPins(item);
    const out = [];
    const middle = size.left + size.body / 2;
    if (def.instance) out.push(field({ name: 'instance', type: 'name', dir: 'name' }, middle - 65, -66, 130, 'middle'));
    if (item.type === 'CALL') out.push(field({ name: 'fc', type: 'block', dir: 'name' }, size.left + 4, -24, size.body - 8, 'middle'));
    for (const a of def.args) {
      if (a.above) out.push(field(a, middle - 65, -66, 130, 'middle'));
      if (a.below) out.push(field(a, middle - 65, 14, 130, 'middle'));
    }
    left.forEach((a, i) => out.push(field(a, 0, ROW * (i + 1) - 14, size.left - 8, 'end')));
    right.forEach((a, i) => out.push(field(a, size.left + size.body + 8, ROW * (i + 1) - 14, size.w - size.left - size.body - 8, 'start')));
    return out;
  }
  return def.args.map((a, i) => field(a, 0, i === 0 ? -44 : 17, size.w, 'middle'));
}
