// The signal trace: which signals to record, when, and the record as lanes one
// below the other over the same time.

import { formatValue } from '../core/types.js';
import { traceCsv } from '../core/trace.js';
import { esc } from './ladder.js';
import { operandList } from './watch.js';

const LEFT = 150;
const RIGHT = 92;
const AXIS = 24;
const GAP = 8;
const HIGH = { bit: 24, number: 54 };
const STATES = { waiting: 'Waiting for the trigger', triggered: 'Triggered, recording the rest', recording: 'Recording', done: 'Stopped' };

const seconds = (ms, step = 100) => `${(ms / 1000).toFixed(step >= 1000 ? 0 : step >= 100 ? 1 : step >= 10 ? 2 : 3)} s`;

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

export class TraceView {
  constructor(app, panel) {
    this.app = app;
    this.panel = panel;
    this.reset();
    panel.addEventListener('toggle', (e) => { if (e.target.matches?.('.setup')) this.setup = e.target.open; }, true);
    panel.addEventListener('pointermove', (e) => this.hover(e));
    panel.addEventListener('pointerleave', () => { this.at = null; this.drawCursor(); });
  }

  reset() {
    this.marks = [];
    this.at = null;
    this.window = null; // { from, to } while zoomed in
    this.setup = null; // whether the settings are unfolded, null before anybody chose
    this.drawn = 0;
    this.title = ''; // of a record that comes from a check and not from the running controller
    this.failed = null;
  }

  html() {
    const { trace } = this.app.project;
    const chips = trace.signals.map((s, i) => `<span class="chip">${esc(s)}<button class="quiet" data-trace-drop="${i}" title="Remove" aria-label="Remove ${esc(s)}">✕</button></span>`);
    return `${operandList('traceNames', this.app)}
      <details class="setup"${this.setup ?? !this.tracer ? ' open' : ''}><summary>Signals and trigger</summary><div class="fields trace-setup">
        <label class="wide">Signals<span class="chips">${chips.join('')}<input data-trace="add" list="traceNames" placeholder="Add a signal" aria-label="Add a signal" spellcheck="false"${trace.signals.length >= 16 ? ' disabled' : ''}></span></label>
        <label>Start when, empty for at once<input data-trace="trigger" list="traceNames" value="${esc(trace.trigger)}" spellcheck="false"></label>
        <label>turns<select data-trace="edge"><option value="rising">on</option><option value="falling"${trace.edge === 'falling' ? ' selected' : ''}>off</option></select></label>
        <label>Seconds to keep<input data-trace="seconds" type="number" min="1" max="60" value="${trace.seconds}"></label>
        <button data-trace-do="fill" title="Takes the inputs and outputs of the program, 16 at most">Use inputs and outputs</button>
      </div></details>
      <div class="trace-bar"><button class="primary" data-trace-do="record">Record</button><span id="traceState" role="status"></span><span class="trace-tools"><button data-trace-do="in" title="Zoom in">+</button><button data-trace-do="out" title="Zoom out">−</button><button data-trace-do="left" title="Earlier">←</button><button data-trace-do="right" title="Later">→</button><button data-trace-do="all">All</button><button data-trace-do="save" title="Saves the record as a table for a spreadsheet">Save as CSV</button></span></div>
      <div id="chart" class="chart" tabindex="0" role="img" aria-label="Recorded signals. Arrow keys move the time line, Enter sets a mark."></div>`;
  }

  rendered() { this.draw(); }

  get tracer() { return this.app.tracer; }

  paint() {
    const { tracer } = this;
    const button = this.panel.querySelector('[data-trace-do=record]');
    const text = tracer?.running ? 'Stop' : 'Record';
    if (button.textContent !== text) button.textContent = text;
    const now = performance.now();
    if (tracer && (tracer.count !== this.count || tracer.state !== this.state) && (now - this.drawn > 120 || !tracer.running)) this.draw();
  }

  // ---- drawing

  draw() {
    const { tracer } = this;
    this.drawn = performance.now();
    const state = this.panel.querySelector('#traceState');
    const chart = this.panel.querySelector('#chart');
    this.count = tracer?.count;
    this.state = tracer?.state;
    this.record = tracer?.data();
    this.panel.querySelector('.trace-tools').hidden = !this.record?.times.length;
    if (!this.record?.times.length) {
      state.textContent = tracer ? STATES[tracer.state] : '';
      chart.innerHTML = '<p>Choose signals and press <b>Record</b>. Every scan gives one sample. With a trigger, a fifth of the time before it is kept too.</p>';
      this.geometry = null;
      return;
    }
    const { signals, times, values, trigger } = this.record;
    const start = times[0];
    const end = Math.max(times.at(-1), start + 1);
    // While it records, the picture keeps its scale and fills up from the left.
    const whole = { from: start, to: tracer.running ? start + tracer.size * tracer.cycleMs : end };
    this.whole = whole;
    const { from, to } = this.window ?? whole;
    const width = Math.max(420, (chart.clientWidth || 900) - 2);
    const x = (t) => LEFT + ((t - from) / (to - from)) * (width - LEFT - RIGHT);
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
    const zero = trigger === null ? start : times[trigger];
    const step = tickStep(to - from, (width - LEFT - RIGHT) / 80);
    const ticks = [];
    for (let k = Math.ceil((from - zero) / step - 1e-9); zero + k * step <= to + 1e-6; k++) ticks.push(k * step);
    const svg = [`<svg width="${width}" height="${top + AXIS}" viewBox="0 0 ${width} ${top + AXIS}">`];
    for (const t of ticks) svg.push(`<path class="tick" d="M${x(zero + t).toFixed(1)} 0V${top}"/><text class="time" x="${x(zero + t).toFixed(1)}" y="${top + 15}" text-anchor="middle">${seconds(t, step)}</text>`);
    lanes.forEach((l, i) => {
      const path = lanePath(times, values[i], from, to, x, l.y, width - LEFT - RIGHT);
      const range = l.bit || l.flat ? '' : `<text class="range" x="${LEFT - 6}" y="${l.top + 11}" text-anchor="end">${formatValue(l.type, l.high)}</text><text class="range" x="${LEFT - 6}" y="${l.base}" text-anchor="end">${formatValue(l.type, l.low)}</text>`;
      const name = l.name.length > (l.bit ? 21 : 13) ? `${l.name.slice(0, l.bit ? 20 : 12)}…` : l.name;
      svg.push(`<path class="floor" d="M${LEFT} ${l.base}H${width - RIGHT}"/>`);
      if (l.bit && path) svg.push(`<path class="fill" d="${path}V${l.base}H${path.match(/^M([\d.]+)/)[1]}Z"/>`);
      svg.push(`<text class="name" x="2" y="${l.top + l.height / 2 + 5}">${esc(name)}<title>${esc(l.name)}, ${l.type}</title></text>${range}<path class="line" d="${path}"/><text class="now" x="${width - RIGHT + 8}" y="${l.top + l.height / 2 + 5}" data-now="${i}"></text>`);
    });
    if (trigger !== null && zero >= from && zero <= to) svg.push(`<path class="trigger" d="M${x(zero).toFixed(1)} 0V${top}"/>`);
    svg.push('<g id="traceCursor"></g></svg>');
    chart.innerHTML = svg.join('');
    this.geometry = { from, to, width, top, x, zero };
    this.nowTexts = [...chart.querySelectorAll('[data-now]')];
    this.drawCursor();
  }

  sampleAt(time) {
    const { times } = this.record;
    let low = 0;
    let high = times.length - 1;
    while (low < high) { const mid = (low + high + 1) >> 1; if (times[mid] <= time) low = mid; else high = mid - 1; }
    return low;
  }

  drawCursor() {
    const { geometry: g } = this;
    const group = this.panel.querySelector('#traceCursor');
    if (!g || !group) return;
    const { times, values, signals, trigger } = this.record;
    const inView = (t) => t >= g.from && t <= g.to;
    this.marks = this.marks.filter((t) => t >= times[0]);
    group.innerHTML = [
      ...this.marks.map((t, i) => (inView(t) ? `<path class="mark" d="M${g.x(t).toFixed(1)} 0V${g.top}"/><text class="mark-name" x="${(g.x(t) + 4).toFixed(1)}" y="10">${'AB'[i]}</text>` : '')),
      this.at !== null && inView(this.at) ? `<path class="cursor" d="M${g.x(this.at).toFixed(1)} 0V${g.top}"/>` : '',
    ].join('');
    const index = this.at === null ? times.length - 1 : this.sampleAt(this.at);
    this.nowTexts.forEach((el, i) => { el.textContent = formatValue(signals[i].type, signals[i].type === 'Bool' ? Boolean(values[i][index]) : values[i][index]); });
    const parts = [this.title || STATES[this.tracer.state]];
    if (this.at !== null) parts.push(`at ${seconds(times[index] - g.zero, 1)}${trigger === null ? '' : ' from the trigger'}`);
    if (this.marks.length === 1) parts.push(this.title && this.marks[0] === this.failed ? 'it failed at A' : `A at ${seconds(this.marks[0] - g.zero, 1)}, click again for B`);
    if (this.marks.length === 2) {
      const [a, b] = this.marks;
      parts.push(`A to B: ${Math.round(Math.abs(b - a))} ms, ${Math.abs(this.sampleAt(b) - this.sampleAt(a))} scans`);
    }
    if (this.at === null && !this.marks.length) parts.push('point at the picture for values, click to measure a time');
    this.panel.querySelector('#traceState').textContent = parts.join(', ');
  }

  // ---- input

  timeAt(e) {
    const { geometry: g } = this;
    const svg = this.panel.querySelector('#chart svg');
    if (!g || !svg) return null;
    const px = e.clientX - svg.getBoundingClientRect().left;
    if (px < LEFT || px > g.width - RIGHT) return null;
    const time = g.from + ((px - LEFT) / (g.width - LEFT - RIGHT)) * (g.to - g.from);
    return this.record.times[this.sampleAt(time)];
  }

  hover(e) {
    const at = e.target.closest?.('#chart') ? this.timeAt(e) : null;
    if (at === this.at) return;
    this.at = at;
    this.drawCursor();
  }

  setMark(time) {
    if (time === null || time === undefined) return;
    this.marks = this.marks.length === 1 ? [...this.marks, time] : [time];
    this.drawCursor();
  }

  zoom(way) {
    const { whole } = this;
    if (!this.geometry) return;
    const { from, to } = this.geometry;
    const span = to - from;
    const middle = this.marks.at(-1) ?? (from + to) / 2;
    const least = Math.min(whole.to - whole.from, this.tracer.cycleMs * 10);
    let [a, b] = [from, to];
    if (way === 'in') { const s = Math.max(least, span / 2); a = middle - s / 2; b = a + s; }
    if (way === 'out') { a = from - span / 2; b = to + span / 2; }
    if (way === 'left') { a -= span / 2; b -= span / 2; }
    if (way === 'right') { a += span / 2; b += span / 2; }
    const size = b - a;
    if (way === 'all' || size >= whole.to - whole.from) this.window = null;
    else { a = Math.max(whole.from, Math.min(whole.to - size, a)); this.window = { from: a, to: a + size }; }
    this.draw();
  }

  click(button, e) {
    const { app } = this;
    if (!button) { if (e.target.closest('#chart')) this.setMark(this.timeAt(e)); return; }
    const { traceDrop, traceDo } = button.dataset;
    if (traceDrop) app.change((p) => { p.trace.signals.splice(Number(traceDrop), 1); });
    if (traceDo === 'record') {
      if (this.tracer?.running) this.tracer.stop();
      else {
        this.reset();
        app.startTrace();
        if (this.tracer?.running) this.panel.querySelector('.setup').open = false;
      }
      this.draw();
      this.paint();
    } else if (traceDo === 'fill') {
      const add = app.ioNames().filter((n) => !app.project.trace.signals.includes(n));
      if (add.length) app.change((p) => { p.trace.signals = [...p.trace.signals, ...add].slice(0, 16); });
      else app.toast('The inputs and outputs of the program are in the list.');
    } else if (traceDo === 'save') {
      app.download(traceCsv(this.record), 'text/csv', 'trace.csv');
    } else if (traceDo) this.zoom(traceDo);
  }

  changed(el) {
    const { app } = this;
    const field = el.dataset.trace;
    if (!field) return;
    if (field === 'add') {
      const name = el.value.trim();
      if (!name) return;
      app.change((p) => { p.trace.signals = [...p.trace.signals, name].slice(0, 16); });
      this.panel.querySelector('[data-trace=add]').focus();
      return;
    }
    let value = el.value.trim();
    if (field === 'seconds') value = Math.max(1, Math.min(60, Math.round(Number(value)) || 10));
    app.change((p) => { p.trace[field] = value; }, { keepDock: true, keepEditor: true });
    el.value = value;
  }

  key(e) {
    if (e.target.id !== 'chart' || !this.geometry) return;
    const { times } = this.record;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const by = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowLeft' ? -1 : 1);
      const now = this.at === null ? times.length - 1 : this.sampleAt(this.at);
      this.at = times[Math.max(0, Math.min(times.length - 1, now + by))];
      this.drawCursor();
    }
    if (e.key === 'Enter') this.setMark(this.at);
    if (e.key === 'Escape') { this.marks = []; this.at = null; this.drawCursor(); }
  }
}
