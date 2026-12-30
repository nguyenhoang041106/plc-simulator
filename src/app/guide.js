// The guide: a window over the page with texts, all instructions and common
// patterns. Its pictures are recorded on the simulated controller.

import { DEMOS, PATTERNS, demoProject, runDemo } from '../core/guide.js';
import { GROUPS, INSTRUCTIONS } from '../core/instructions.js';
import { resolveOperand } from '../core/operand.js';
import { blockLabel, itemsOf } from '../core/program.js';
import { formatValue } from '../core/types.js';
import { drawNetwork, esc, liveParts, paint } from './ladder.js';
import { laneChart, seconds } from './lanes.js';
import { layoutNetwork } from './layout.js';
import { ONWARD, START } from './pages.js';
import { tileIcon } from './palette.js';

const KEYS = { NO: 'C', NC: 'X', COIL: 'O', TON: 'T' };
// What the help of TIA Portal calls the instructions that have no short name.
const SIEMENS = {
  NO: 'Normally open contact', NC: 'Normally closed contact', NOT: 'Invert RLO', COIL: 'Assignment', NCOIL: 'Negate assignment', S: 'Set output', R: 'Reset output',
  P: 'Scan operand for positive signal edge', N: 'Scan operand for negative signal edge',
};
const MORE = {
  P: 'p-toggle', S: 'p-gap', R: 'p-alarm', TON: 'p-flash', CMP: 'p-gap', NC: 'inputs', NO: 'p-seal-in', RS: 'p-alarm', CALL: 'scan', MOD: 'values', MUL: 'values',
};

const CHAPTERS = [
  { title: 'Using the page', pages: START },
  { title: 'Common patterns', pages: PATTERNS.map((demo) => ({ id: `p-${demo.id}`, title: demo.title, demo })) },
  ...GROUPS.map((group) => ({
    title: group,
    pages: Object.entries(INSTRUCTIONS).filter(([, d]) => d.group === group).map(([type, d]) => ({ id: `i-${type}`, title: d.name, type, demo: DEMOS[type] })),
  })),
  { title: 'Beyond this page', pages: ONWARD },
];
const PAGES = CHAPTERS.flatMap((c) => c.pages);
const titleOf = (id) => PAGES.find((p) => p.id === id).title;

export class GuideView {
  constructor(app, dialog) {
    this.app = app;
    this.dialog = dialog;
    this.now = 'first';
    this.demo = null;
    dialog.innerHTML = `<div class="guide">
      <header><b>Guide</b><select aria-label="Page">${CHAPTERS.map((c) => `<optgroup label="${c.title}">${c.pages.map((p) => `<option value="${p.id}">${esc(p.title)}</option>`).join('')}</optgroup>`).join('')}</select><button data-close>Close</button></header>
      <nav aria-label="Pages of the guide">${CHAPTERS.map((c) => `<h2>${c.title}</h2>${c.pages.map((p) => `<button class="quiet" data-page="${p.id}">${p.type ? tileIcon(p.type) : ''}${esc(p.title)}</button>`).join('')}`).join('')}</nav>
      <article tabindex="-1"></article></div>`;
    this.article = dialog.querySelector('article');
    dialog.addEventListener('click', (e) => this.click(e));
    dialog.querySelector('select').addEventListener('change', (e) => this.show(e.target.value));
    dialog.addEventListener('input', (e) => { if (e.target.type === 'range') this.moment(Number(e.target.value)); });
    dialog.addEventListener('pointermove', (e) => this.hover(e));
    // Keys belong to the guide while it is open.
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'F1') e.preventDefault();
      if (e.key !== 'Escape' && e.key !== 'Tab') e.stopPropagation();
    });
    window.addEventListener('resize', () => { if (this.dialog.open && this.demo) this.drawChart(); });
  }

  open(id = this.now) {
    if (!this.dialog.open) { if (this.dialog.showModal) this.dialog.showModal(); else this.dialog.open = true; }
    this.show(id);
  }

  close() {
    if (this.dialog.close) this.dialog.close(); else this.dialog.open = false;
  }

  show(id) {
    const index = PAGES.findIndex((p) => p.id === id);
    const page = PAGES[index];
    this.now = id;
    this.demo = null;
    const [before, after] = [PAGES[index - 1], PAGES[index + 1]];
    this.article.innerHTML = `<h1>${esc(page.title)}</h1>${page.html ?? this.demoHtml(page)}
      <footer>${before ? `<button data-page="${before.id}">← ${esc(before.title)}</button>` : '<span></span>'}${after ? `<button data-page="${after.id}">${esc(after.title)} →</button>` : ''}</footer>`;
    const version = this.article.querySelector('[data-version]');
    if (version) version.textContent = this.dialog.dataset.version;
    for (const b of this.dialog.querySelectorAll('nav [data-page]')) {
      const here = b.dataset.page === id;
      b.toggleAttribute('aria-current', here);
      if (here) b.scrollIntoView?.({ block: 'nearest' });
    }
    this.dialog.querySelector('select').value = id;
    this.article.scrollTop = 0;
    this.article.focus({ preventScroll: true });
    if (page.demo) this.startDemo(page.demo);
  }

  // ---- a program with its picture

  demoHtml({ type, demo }) {
    const def = INSTRUCTIONS[type];
    const facts = def && [
      def.types && `Data types: ${def.types.join(', ')}.`,
      KEYS[type] && `Key: <kbd>${KEYS[type]}</kbd>.`,
      `In TIA Portal: ${SIEMENS[type] ?? (type === 'CALL' ? 'drag the FC from the project tree into a network' : type === 'CMP' ? 'CMP ==, CMP &gt;= and so on' : def.label)}.`,
    ].filter(Boolean).join(' ');
    return `${def ? `<p class="lead">${esc(def.help)}</p>` : ''}
      <p>${esc(demo.say)}</p>
      <div class="demo"><div class="demo-program"></div><div class="chart"></div>
        <label class="moment"><span></span><input type="range" min="0" aria-label="Moment shown in the network"></label></div>
      <p class="row"><button class="primary" data-try>Open as a project</button>${type ? '<button data-insert-type title="At the chosen place in your program">Insert into my program</button>' : ''}</p>
      ${facts ? `<p class="small">${facts}</p>` : ''}${MORE[type] ? `<p class="small">See also: <button class="link" data-page="${MORE[type]}">${esc(titleOf(MORE[type]))}</button></p>` : ''}`;
  }

  startDemo(demo) {
    const run = runDemo(demo);
    const { project, record, cpuAt } = run;
    const byName = new Map(project.tags.map((t) => [t.name.toLowerCase(), t]));
    const view = {
      tag: (text) => byName.get(String(text ?? '').toLowerCase()),
      blockName: (label) => project.blocks.find((b) => blockLabel(b) === label)?.name ?? '',
      problems: () => undefined,
    };
    const box = this.article.querySelector('.demo-program');
    box.innerHTML = project.blocks.flatMap((b) => b.networks.map((n, i) => `<div class="demo-net"><b>${b.kind === 'FC' ? `${blockLabel(b)}, network` : 'Network'} ${i + 1}</b> ${esc(n.title)}</div><div class="canvas">${drawNetwork(layoutNetwork(n), view)}</div>`)).join('');
    const items = new Map(project.blocks.flatMap((b) => b.networks).flatMap((n) => [...itemsOf(n.rung)]).map((i) => [i.id, i]));
    const { program } = cpuAt(0);
    const lookup = (text, type) => { const ref = resolveOperand(text, { tags: program.tags, instances: program.instances }, type); return ref.error ? null : ref; };
    this.demo = { demo, record, cpuAt, parts: liveParts(box, items, lookup), at: 0 };
    const slider = this.article.querySelector('input[type=range]');
    slider.max = record.times.length - 1;
    // Begin where the last signal is on, or changes: that is the point of the example.
    const last = record.values.at(-1);
    const first = last.findIndex((v) => v !== last[0]);
    this.demo.at = Math.min(record.times.length - 1, first + (demo.seconds > 1 ? Math.round(record.times.length / 40) : 0));
    this.drawChart();
  }

  drawChart() {
    const chart = this.article.querySelector('.chart');
    const { record } = this.demo;
    const width = Math.max(320, (chart.clientWidth || 640) - 2);
    this.lanes = laneChart(record, { from: 0, to: record.times.at(-1), zero: 0, width });
    chart.innerHTML = this.lanes.svg;
    this.nowTexts = [...chart.querySelectorAll('[data-now]')];
    this.moment(this.demo.at);
  }

  moment(n) {
    const { record, cpuAt, parts } = this.demo;
    this.demo.at = n;
    const time = record.times[n];
    this.article.querySelector('.over').innerHTML = `<path class="cursor" d="M${this.lanes.x(time).toFixed(1)} 0V${this.lanes.top}"/>`;
    this.nowTexts.forEach((el, i) => { const { type } = record.signals[i]; el.textContent = formatValue(type, type === 'Bool' ? Boolean(record.values[i][n]) : record.values[i][n]); });
    this.article.querySelector('.moment span').textContent = `The network after ${seconds(time, 10)}`;
    const slider = this.article.querySelector('input[type=range]');
    if (Number(slider.value) !== n) slider.value = n;
    paint(parts, cpuAt(n));
  }

  hover(e) {
    const svg = this.demo && e.target.closest?.('.chart svg');
    if (!svg) return;
    const time = this.lanes.timeAt(e.clientX - svg.getBoundingClientRect().left);
    if (time === null) return;
    const { times } = this.demo.record;
    this.moment(Math.max(0, Math.min(times.length - 1, Math.round((time / times.at(-1)) * (times.length - 1)))));
  }

  // ---- buttons

  click(e) {
    const { app } = this;
    if (e.target === this.dialog || e.target.closest('[data-close]')) { this.close(); return; }
    const page = e.target.closest('[data-page]')?.dataset.page;
    if (page) { this.show(page); return; }
    if (e.target.closest('[data-try]')) {
      if (!app.mayReplace()) return;
      const { demo } = this.demo;
      this.close();
      app.open(demoProject(demo), { start: true });
      app.show('program');
    }
    if (e.target.closest('[data-insert-type]')) {
      this.close();
      app.show('program');
      app.editor.insert(this.now.slice(2));
    }
  }
}
