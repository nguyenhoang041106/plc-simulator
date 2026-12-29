// Draws a network as SVG text and keeps the drawing up to date while the
// controller runs.

import { INSTRUCTIONS, argType } from '../core/instructions.js';
import { blockLabel } from '../core/program.js';
import { formatValue } from '../core/types.js';
import { boxPins, fieldsOf, ROW } from './layout.js';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

const cut = (text, width) => {
  const room = Math.max(3, Math.floor((width - 4) / 6.7));
  return text.length > room ? `${text.slice(0, room - 1)}…` : text;
};
const line = (x1, y1, x2, y2, cls, src = '') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}"${src && ` data-src="${src}"`}/>`;
const sourceOf = (from) => (from.series ? `s:${from.series}` : `i:${from.item}`);

// Short codes under which the drawing asks for its live values.
function drawField(item, field, view, problems) {
  const { arg, x, y, w, h, anchor } = field;
  const special = arg.name === 'instance' || arg.name === 'fc';
  const text = special ? item[arg.name] : item.args[arg.name];
  const wrong = problems?.some((m) => m.arg === arg.name);
  const tag = special ? null : view.tag(text);
  const tx = anchor === 'middle' ? x + w / 2 : anchor === 'end' ? x + w : x;
  const shape = INSTRUCTIONS[item.type].shape;
  const pin = shape === 'box' && !special && !arg.above && !arg.below;
  const second = tag && !pin && arg.name === 'operand' ? tag.address : '';
  const block = arg.name === 'fc' && view.blockName(text);
  const shown = block ? `${text} ${block}` : text;
  const base = pin ? y + 13 : second ? y + 11 : y + 19;
  const cls = `operand${wrong ? ' wrong' : ''}${text ? '' : ' missing'}${arg.optional ? ' optional' : ''}`;
  return `<g class="${cls}" data-arg="${arg.name}">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>
    <text x="${tx}" y="${base}" text-anchor="${anchor}">${esc(cut(shown || (arg.optional ? '…' : '???'), w))}</text>
    ${second ? `<text class="address" x="${tx}" y="${base + 13}" text-anchor="${anchor}">${esc(second)}</text>` : ''}
    ${pin ? `<text class="value" x="${tx}" y="${base + 13}" text-anchor="${anchor}" data-value="${arg.name}"></text>` : ''}
    <title>${esc([arg.name === 'operand' ? '' : arg.name, text, tag && `${tag.address} ${tag.type}`, tag?.comment, arg.hint].filter(Boolean).join('  '))}</title>
  </g>`;
}

function symbol(item, size) {
  const def = INSTRUCTIONS[item.type];
  const c = size.w / 2;
  const [before, after] = [`n:${item.id}`, `i:${item.id}`];
  const value = def.args.some((a) => a.name === 'operand') && def.shape !== 'box' && !def.args.some((a) => a.name === 'edge')
    ? `<text class="value" x="${c}" y="25" text-anchor="middle" data-value="operand"></text>` : '';
  if (def.shape === 'contact') {
    const g = def.glyph.length > 1 ? 18 : 9;
    return `${line(0, 0, c - g, 0, 'wire', before)}${line(c + g, 0, size.w, 0, 'wire', after)}
      <path class="ink" d="M${c - g} -13V13M${c + g} -13V13"/>
      ${def.glyph === '/' ? `<path class="ink" d="M${c - g + 1} 11L${c + g - 1} -11"/>` : def.glyph ? `<text class="glyph" x="${c}" y="4.5" text-anchor="middle">${def.glyph}</text>` : ''}${value}`;
  }
  if (def.shape === 'coil') {
    return `${line(0, 0, c - 14, 0, 'wire', before)}${line(c + 14, 0, size.w, 0, 'wire', after)}
      <path class="ink" d="M${c - 8} -13Q${c - 20} 0 ${c - 8} 13M${c + 8} -13Q${c + 20} 0 ${c + 8} 13"/>
      ${def.glyph === '/' ? `<path class="ink" d="M${c - 6} 9L${c + 6} -9"/>` : def.glyph ? `<text class="glyph" x="${c}" y="4.5" text-anchor="middle">${def.glyph}</text>` : ''}${value}`;
  }
  if (def.shape === 'compare') {
    return `${line(0, 0, c - 26, 0, 'wire', before)}${line(c + 26, 0, size.w, 0, 'wire', after)}
      <path class="ink" d="M${c - 26} -16V16M${c + 26} -16V16"/>
      <text class="glyph" x="${c}" y="-1" text-anchor="middle">${esc(item.op)}</text><text class="kind" x="${c}" y="12" text-anchor="middle">${item.dataType}</text>
      <text class="value" x="${c + 32}" y="-9" data-value="IN1"></text><text class="value" x="${c + 32}" y="17" data-value="IN2"></text>`;
  }
  const { left, right } = boxPins(item);
  const rows = Math.max(left.length, right.length);
  const [x0, x1] = [size.left, size.left + size.body];
  const middle = (x0 + x1) / 2;
  const pins = [
    ...(def.in ? [`<text class="pin" x="${x0 + 6}" y="4">${def.in}</text>`] : []),
    ...(def.out ? [`<text class="pin" x="${x1 - 6}" y="4" text-anchor="end">${def.out}</text>`] : []),
    ...left.map((a, i) => `<text class="pin" x="${x0 + 6}" y="${ROW * (i + 1) + 4}">${a.name}</text>${line(x0 - 6, ROW * (i + 1), x0, ROW * (i + 1), 'ink')}`),
    ...right.map((a, i) => `<text class="pin" x="${x1 - 6}" y="${ROW * (i + 1) + 4}" text-anchor="end">${a.name}</text>${line(x1, ROW * (i + 1), x1 + 6, ROW * (i + 1), 'ink')}`),
  ];
  return `${line(0, 0, x0, 0, 'wire', before)}${line(x1, 0, size.w, 0, 'wire', after)}
    <rect class="case" x="${x0}" y="-41" width="${size.body}" height="${53 + ROW * rows}" rx="4"/>
    <text class="glyph" x="${middle}" y="-26" text-anchor="middle">${def.label}</text>
    ${item.dataType ? `<text class="kind" x="${middle}" y="-13" text-anchor="middle">${item.dataType}</text>` : ''}
    ${def.instance === 'timer' ? `<rect class="gauge" x="${x0 + 8}" y="-19" width="${size.body - 16}" height="4" rx="2"/><rect class="gauge-fill" x="${x0 + 8}" y="-19" width="0" height="4" rx="2" data-gauge="${size.body - 16}"/>` : ''}
    ${pins.join('')}`;
}

// view: { tag(text), blockName(label), problems(itemId) }
export function drawNetwork(layout, view) {
  const { width, height, rail } = layout;
  const wires = layout.wires.map((w) => line(w.x1, w.y1, w.x2, w.y2, 'wire', sourceOf(w.from)));
  const slots = layout.slots.map((s) => `<g class="slot" data-series="${s.series}" data-index="${s.index}" transform="translate(${s.x},${s.y})"><rect x="-11" y="-18" width="22" height="36"/><circle r="5"/><path d="M0 -17V17"/></g>`);
  const elements = layout.elements.map((e) => {
    const problems = view.problems(e.item.id);
    const level = problems?.some((m) => m.level === 'error') ? ' has-error' : problems ? ' has-warning' : '';
    return `<g class="element ${INSTRUCTIONS[e.item.type].shape}${level}" data-item="${e.item.id}" transform="translate(${e.x},${e.y})">
      <rect class="body" x="-5" y="${-e.above}" width="${e.w + 10}" height="${e.above + e.below - 2}" rx="6"/>
      ${symbol(e.item, e)}${fieldsOf(e.item, e).map((f) => drawField(e.item, f, view, problems)).join('')}
    </g>`;
  });
  const empty = layout.series.filter((s) => s.empty).map((s) => {
    const root = s.x === rail;
    return root
      ? `<text class="hint" x="${s.x + 84}" y="${s.y + 4}">Empty network. Choose an instruction or drag one here.</text>`
      : view.problems(s.id) ? `<circle class="gap" cx="${s.x + 37}" cy="${s.y}" r="10"/>` : '';
  });
  return `<svg class="rung" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect class="rail" x="${rail - 4}" y="4" width="4" height="${height - 8}"/>
    ${wires.join('')}${empty.join('')}${slots.join('')}${elements.join('')}</svg>`;
}

// Collects everything in a drawing that changes while the program runs.
// lookup(text, type) returns a reference the controller can read, or null.
export function liveParts(root, items, lookup) {
  const wires = [...root.querySelectorAll('[data-src]')].map((el) => ({ el, kind: el.dataset.src[0], id: el.dataset.src.slice(2), last: null }));
  const elements = [...root.querySelectorAll('[data-item]')].map((el) => ({ el, id: el.dataset.item, last: null }));
  const values = [];
  const gauges = [];
  for (const el of root.querySelectorAll('[data-value]')) {
    const item = items.get(el.closest('[data-item]').dataset.item);
    const def = INSTRUCTIONS[item.type];
    const arg = def.args.find((a) => a.name === el.dataset.value);
    const type = argType(item, arg);
    const text = item.args[arg.name];
    if (def.instance && ['ET', 'CV', 'QD'].includes(arg.name)) values.push({ el, ref: lookup(`${item.instance}.${arg.name}`, type), last: null });
    else if (text && !/^([-+]?\d|T#|TIME#)/i.test(text)) values.push({ el, ref: lookup(text, type), last: null });
  }
  for (const el of root.querySelectorAll('[data-gauge]')) {
    const { instance } = items.get(el.closest('[data-item]').dataset.item);
    gauges.push({ el, room: Number(el.dataset.gauge), ET: lookup(`${instance}.ET`, 'Time'), PT: lookup(`${instance}.PT`, 'Time'), last: null });
  }
  return { wires, elements, values: values.filter((v) => v.ref), gauges: gauges.filter((g) => g.ET && g.PT) };
}

const set = (part, value, apply) => { if (part.last !== value) { part.last = value; apply(part.el, value); } };
const state = (el, value) => { el.classList.toggle('on', value === true); el.classList.toggle('off', value === false); };

// cpu is null while there is nothing to watch.
export function paint(parts, cpu) {
  for (const w of parts.wires) {
    const f = cpu?.flow.get(w.id);
    set(w, f === undefined ? null : w.kind === 's' ? f : w.kind === 'n' ? f.in : f.out, state);
  }
  for (const e of parts.elements) set(e, cpu?.flow.get(e.id)?.out ?? null, state);
  for (const v of parts.values) {
    set(v, cpu ? formatValue(v.ref.type, cpu.peekRef(v.ref)) : '', (el, text) => { el.textContent = text; el.classList.toggle('no', text === 'FALSE'); });
  }
  for (const g of parts.gauges) {
    const PT = cpu ? cpu.peekRef(g.PT) : 0;
    set(g, PT > 0 ? Math.round((g.room * cpu.peekRef(g.ET)) / PT) : 0, (el, width) => el.setAttribute('width', width));
  }
}

export const blockTitle = (block) => `${blockLabel(block)} ${block.name}`;
