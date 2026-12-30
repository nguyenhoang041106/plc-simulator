// Draws recorded signals as lanes one below the other over the same time. Used
// by the trace and by the guide.

import { formatValue } from '../core/types.js';
import { esc } from './ladder.js';

const AXIS = 24;
const GAP = 8;
const HIGH = { bit: 24, number: 54 };

export const seconds = (ms, step = 100) => `${(ms / 1000).toFixed(step >= 1000 ? 0 : step >= 100 ? 1 : step >= 10 ? 2 : 3)} s`;

// Steps of 1, 2 or 5 that give about this many marks.
export function tickStep(span, marks) {
  const raw = span / marks;
  const base = 10 ** Math.floor(Math.log10(raw));
  return base * [1, 2, 5, 10].find((f) => f * base >= raw * 0.999);
}

// The line of one signal as a path. Values hold until the next sample. More
// samples than pixels are drawn as the range they cover in each pixel.
export function lanePath(times, values, from, to, x, y, width) {
  const first = Math.max(0, times.findLastIndex((t) => t <= from));
  let last = times.findIndex((t) => t > to);
  if (last < 0) last = times.length;
  if (first >= last) return '';
  const n = (v) => Math.round(v * 10) / 10;
  if (last - first > width * 2) {
    let path = '';
    for (let i = first; i < last;) {
      const pixel = Math.floor(x(times[i]));
      let [low, high] = [values[i], values[i]];
      const begin = values[i];
      let end = begin;
      for (; i < last && Math.floor(x(times[i])) === pixel; i++) { end = values[i]; low = Math.min(low, end); high = Math.max(high, end); }
      path += `${path ? 'L' : 'M'}${pixel} ${n(y(begin))}${low === high ? '' : `V${n(y(low))}V${n(y(high))}V${n(y(end))}`}`;
    }
    return path;
  }
  let path = `M${n(x(Math.max(from, times[first])))} ${n(y(values[first]))}`;
  for (let i = first + 1; i < last; i++) if (values[i] !== values[i - 1]) path += `H${n(x(times[i]))}V${n(y(values[i]))}`;
  return `${path}H${n(x(Math.min(to, times[last - 1])))}`;
}

// view: { from, to, zero, width }, where zero is the moment that counts as 0 s.
// Returns the picture, its height without the axis, where the lanes begin and
// end, and functions from a moment to its place and back.
export function laneChart({ signals, times, values }, { from, to, zero, width }) {
  const narrow = width < 520;
  const left = narrow ? 112 : 150;
  const right = width - (narrow ? 72 : 92);
  const x = (t) => left + ((t - from) / (to - from)) * (right - left);
  const timeAt = (px) => (px < left || px > right ? null : from + ((px - left) / (right - left)) * (to - from));
  let top = 13;
  const lanes = signals.map((s, i) => {
    const bit = s.type === 'Bool';
    const height = bit ? HIGH.bit : HIGH.number;
    let [low, high] = [0, 1];
    if (!bit) { [low, high] = [Infinity, -Infinity]; for (const v of values[i]) { if (v < low) low = v; if (v > high) high = v; } }
    const flat = low === high;
    const base = top + height - 3;
    const y = (v) => (flat ? top + height / 2 : base - ((v - low) / (high - low)) * (height - 6));
    const lane = { name: s.name, type: s.type, top, height, low, high, flat, bit, y, base };
    top += height + GAP;
    return lane;
  });
  const step = tickStep(to - from, (right - left) / 80);
  const ticks = [];
  for (let k = Math.ceil((from - zero) / step - 1e-9); zero + k * step <= to + 1e-6; k++) ticks.push(k * step);
  const svg = [`<svg width="${width}" height="${top + AXIS}" viewBox="0 0 ${width} ${top + AXIS}">`];
  for (const t of ticks) svg.push(`<path class="tick" d="M${x(zero + t).toFixed(1)} 0V${top}"/><text class="time" x="${x(zero + t).toFixed(1)}" y="${top + 15}" text-anchor="middle">${seconds(t, step)}</text>`);
  lanes.forEach((l, i) => {
    const path = lanePath(times, values[i], from, to, x, l.y, right - left);
    const range = l.bit || l.flat ? '' : `<text class="range" x="${left - 6}" y="${l.top + 11}" text-anchor="end">${formatValue(l.type, l.high)}</text><text class="range" x="${left - 6}" y="${l.base}" text-anchor="end">${formatValue(l.type, l.low)}</text>`;
    const most = (l.bit ? 21 : 13) - (narrow ? 5 : 0);
    const name = l.name.length > most ? `${l.name.slice(0, most - 1)}…` : l.name;
    svg.push(`<path class="floor" d="M${left} ${l.base}H${right}"/>`);
    if (l.bit && path) svg.push(`<path class="fill" d="${path}V${l.base}H${path.match(/^M([\d.]+)/)[1]}Z"/>`);
    svg.push(`<text class="name" x="2" y="${l.top + l.height / 2 + 5}">${esc(name)}<title>${esc(l.name)}, ${l.type}</title></text>${range}<path class="line" d="${path}"/><text class="now" x="${right + 8}" y="${l.top + l.height / 2 + 5}" data-now="${i}"></text>`);
  });
  svg.push('<g class="over"></g></svg>');
  return { svg: svg.join(''), top, x, timeAt };
}
