// Ties everything together: the project with its history, the controller and
// its clock, and the parts of the page.

import { compile } from '../core/compile.js';
import { Cpu } from '../core/cpu.js';
import { EXAMPLES } from '../core/examples.js';
import { GROUPS, INSTRUCTIONS } from '../core/instructions.js';
import { Plant, moveMachine, runScan } from '../core/machines.js';
import { blockLabel, newFc, newProject, newStartup, programText, readProject } from '../core/program.js';
import { Trace } from '../core/trace.js';
import { ControllerPanel } from './controller.js';
import { Dock } from './dock.js';
import { History, terminalNames } from './edit.js';
import { Editor } from './editor.js';
import { GuideView } from './guide.js';
import { blockTitle, esc } from './ladder.js';
import { MachinePanel } from './machine.js';
import { drawPalette, tileIcon } from './palette.js';
import { recall, remember } from './store.js';

// There the drawing needs all the room it can get.
const onPhone = () => window.innerWidth <= 560;
const $ = (id) => document.getElementById(id);

class App {
  constructor() {
    this.cpu = new Cpu();
    this.layouts = new Map();
    this.speed = 1;
    this.held = false;
    this.debt = 0;
    this.aboutOpen = !onPhone();
    this.cursor = null;
    this.waiting = new Map();
    this.reads = new Map();
    this.dirty = new Set();
    this.busy = null;
    this.history = new History(newProject());
    this.compiled = compile(this.project);
    this.text = programText(this.project);
    this.blockId = this.project.blocks[0].id;
    this.editor = new Editor(this, $('editor'));
    this.dock = new Dock(this, $('tabs'), $('panel'));
    this.panel = new ControllerPanel(this, $('controller'));
    this.machine = new MachinePanel(this, $('machine'));
    this.guide = new GuideView(this, $('guide'));
    this.plant = null;
    this.tracer = null;
    this.areas = { editor: $('editor'), dock: $('dock'), controller: $('controller'), blocks: $('blocks') };
  }

  // ---- project

  get project() { return this.history.project; }
  get block() { return this.project.blocks.find((b) => b.id === this.blockId) ?? this.project.blocks[0]; }
  blockIn(project) { return project.blocks.find((b) => b.id === this.block.id); }
  networkIn(project, id) { return project.blocks.flatMap((b) => b.networks).find((n) => n.id === id); }
  network(id) { return this.block.networks.find((n) => n.id === id); }
  get monitoring() { return this.cpu.state === 'RUN' && this.cpu.program?.text === this.text; }

  change(edit, { keepDock = false, keepEditor = false } = {}) {
    const before = this.project;
    const result = this.history.change(edit);
    if (this.project !== before) this.refresh({ keepDock, keepEditor });
    return result;
  }

  refresh({ keepDock = false, keepEditor = false } = {}) {
    this.compiled = compile(this.project);
    this.text = programText(this.project);
    if ((this.plant?.def.id ?? '') !== this.project.machine) this.placeMachine();
    if (this.cursor && !this.network(this.cursor.network)) this.cursor = null;
    if (keepEditor) this.editor.collect(); else this.draw('editor');
    if (keepDock) this.dock.renderTabs(); else this.draw('dock');
    this.draw('blocks');
    this.draw('controller');
    this.showSync();
    const kept = JSON.stringify(this.project);
    remember('project', kept);
    if (this.project.exercise) remember(`exercise-${this.project.exercise}`, kept);
  }

  // A part of the page is not redrawn while the mouse button is down in it,
  // because the click would then hit nothing.
  draw(part) {
    if (this.busy === part) { this.dirty.add(part); return; }
    this.dirty.delete(part);
    if (part === 'editor') this.editor.render();
    if (part === 'dock') this.dock.render();
    if (part === 'controller') { this.panel.render(); this.machine.render(); }
    if (part === 'blocks') this.drawBlocks();
  }

  flush() {
    this.busy = null;
    const parts = [...this.dirty];
    this.dirty.clear();
    parts.forEach((p) => this.draw(p));
  }

  open(project, { start = false } = {}) {
    this.editor.typing.close(false);
    this.cpu.stop();
    this.cpu = new Cpu();
    this.plant = project.machine ? new Plant(project.machine) : null;
    this.tracer = null;
    this.dock.views.trace.reset();
    this.waiting.clear();
    this.reads.clear();
    this.held = false;
    this.history = new History(project);
    this.blockId = project.blocks[0].id;
    this.cursor = null;
    this.aboutOpen = !onPhone();
    $('toast').classList.remove('show');
    this.panel.rest();
    this.refresh();
    $('editor').scrollTop = 0;
    if (start) this.loadAndRun();
    this.focusEditor();
  }

  // ---- controller and machine

  placeMachine() {
    this.plant = this.project.machine ? new Plant(this.project.machine) : null;
    this.panel.rest();
  }

  repair() {
    this.plant.reset();
    this.plant.sense(this.cpu);
    this.draw('controller');
  }

  // Whatever is left of the scan. The machine moves on when it is over.
  finishScan() {
    this.cpu.finishScan();
    this.scanOver();
  }

  scanOver() {
    if (this.cpu.state !== 'RUN') return;
    this.tracer?.sample(this.cpu);
    if (this.plant) moveMachine(this.cpu, this.plant, this.cpu.program.cycleMs / 1000);
  }

  startTrace() {
    const { trace, error } = Trace.start(this.project.trace, this.project, this.cpu);
    if (error) this.toast(error); else this.tracer = trace;
  }

  // The record of a check that failed.
  showTrace({ text, time, trace }) {
    this.tracer = trace;
    const view = this.dock.views.trace;
    view.reset();
    view.setup = false;
    view.title = `Check: ${text}`;
    view.failed = time * 1000 - trace.cycleMs;
    view.marks = [view.failed];
    this.dock.show('trace');
  }

  // Exercises are kept anyway.
  mayReplace() { return !this.history.past.length || Boolean(this.project.exercise) || window.confirm('Close this project? Save it first if you want to keep it.'); }

  ioNames() { return terminalNames(this.project); }

  loadAndRun() {
    this.editor.typing.close(true);
    const { ok, program, messages } = this.compiled;
    if (!ok) {
      const n = messages.filter((m) => m.level === 'error').length;
      this.dock.show('messages');
      this.toast(n === 1 ? 'Not loaded: one error is left.' : `Not loaded: ${n} errors are left.`);
      return;
    }
    this.cpu.stop();
    this.cpu.download(program);
    this.cpu.run();
    if (this.tracer?.running) {
      this.tracer.stop(); // it points into the old program
      this.startTrace();
    }
    this.held = false;
    this.debt = 0;
    this.stateChanged();
  }

  runCpu() {
    if (!this.cpu.program) { this.loadAndRun(); return; }
    if (this.cpu.run()) { this.debt = 0; this.stateChanged(); }
  }

  stopCpu() { this.cpu.stop(); this.stateChanged(); }

  resetMemory() {
    this.cpu.memoryReset();
    this.stateChanged();
    this.toast('All memory is cleared. The controller is in STOP.');
  }

  toggleHold() {
    this.held = !this.held;
    if (!this.held && this.cpu.work) this.finishScan();
    this.stateChanged();
  }

  stepNetwork() {
    if (!this.ready()) return;
    this.held = true;
    const at = this.cpu.stepNetwork();
    if (!at) this.scanOver();
    this.afterStep(at);
  }

  stepScan() {
    if (!this.ready()) return;
    this.held = true;
    this.finishScan();
    this.afterStep(null);
  }

  ready() {
    if (this.cpu.state === 'RUN') return true;
    this.toast('The controller is in STOP. Press RUN first.');
    return false;
  }

  afterStep(at) {
    const block = at && this.project.blocks.find((b) => blockLabel(b) === at.block);
    if (block && block.id !== this.block.id && this.monitoring) this.openBlock(block.id);
    this.stateChanged();
    this.settle();
    this.editor.markRan(at?.network);
  }

  where() {
    if (this.cpu.state !== 'RUN' || !this.held) return '';
    const at = this.cpu.position;
    return at ? `${at.block}, network ${at.number} is done. The outputs still have their old state.` : 'The scan is over, the outputs are written.';
  }

  stateChanged() {
    this.editor.markRan(null);
    this.editor.collect();
    this.showSync();
    this.panel.paint();
    this.machine.paint();
    this.dock.paint();
  }

  inputState(key) { const [byte, bit] = key.split('.').map(Number); return this.waiting.get(key)?.value ?? this.cpu.input(byte, bit); }

  setInput(key, on) {
    this.waiting.delete(key);
    this.cpu.setInput(...key.split('.').map(Number), on);
    this.reads.set(key, this.cpu.scanCount + (this.cpu.work ? 2 : 1));
  }

  // A short press must not get lost between two scans, so the button is let
  // go only after a scan has read it.
  releaseInput(key, rest) {
    if (this.cpu.state === 'RUN' && this.cpu.scanCount < (this.reads.get(key) ?? 0)) this.waiting.set(key, { value: rest });
    else this.setInput(key, rest);
  }

  settle() {
    for (const [key, { value }] of this.waiting) {
      if (this.cpu.state !== 'RUN' || this.cpu.scanCount >= this.reads.get(key)) this.setInput(key, value);
    }
  }

  tick(dt) {
    const { cpu } = this;
    if (cpu.state === 'RUN' && !this.held) {
      const { cycleMs } = cpu.program;
      this.debt += (Math.min(dt, 250) * this.speed) / cycleMs;
      const until = performance.now() + 12;
      while (this.debt >= 1) {
        runScan(cpu, this.plant);
        this.tracer?.sample(cpu);
        this.debt--;
        if (this.waiting.size) this.settle();
        if (performance.now() > until) { this.debt = 0; break; }
      }
    }
    // A machine does not stand still because the controller is in STOP.
    if (cpu.state !== 'RUN' && this.plant) moveMachine(cpu, this.plant, (Math.min(dt, 250) * this.speed) / 1000);
    this.editor.paint();
    this.panel.paint();
    this.machine.paint();
    this.dock.paint();
  }

  // ---- the rest of the page

  showSync() {
    const el = $('sync');
    const { program } = this.cpu;
    const stale = program && program.text !== this.text;
    el.textContent = !program ? 'Nothing is loaded yet' : stale ? 'Changes are not loaded' : 'The controller has this program';
    el.classList.toggle('stale', Boolean(stale));
    $('undo').disabled = !this.history.past.length;
    $('redo').disabled = !this.history.future.length;
    if (document.activeElement !== $('projectName')) $('projectName').value = this.project.name;
  }

  drawBlocks() {
    const { messages } = this.compiled;
    $('blocks').innerHTML = `${this.project.blocks.map((b) => `<div class="block-row${b.id === this.block.id ? ' open' : ''}"><button class="quiet" data-block="${b.id}">${esc(blockTitle(b))}${messages.some((m) => m.block === b.id) ? ' <span class="dot" title="Has messages">●</span>' : ''}</button>${b.kind === 'OB' && b.number === 1 ? '' : `<button class="quiet" data-block-delete="${b.id}" title="Delete ${blockLabel(b)}" aria-label="Delete ${blockLabel(b)}">✕</button>`}</div>`).join('')}
      <div class="add-row"><button data-block-add="fc">New function</button>${this.project.blocks.some((b) => b.number === 100 && b.kind === 'OB') ? '' : '<button data-block-add="startup">Startup</button>'}</div>`;
  }

  openBlock(id) {
    this.blockId = id;
    this.cursor = null;
    this.draw('editor');
    this.draw('blocks');
    if (this.dock.tab === 'element') this.draw('dock');
  }

  goTo(m) {
    if (!m) return;
    if (m.tag !== undefined) {
      this.dock.show('tags');
      this.dock.panel.querySelector(`[data-tag="${m.tag}"] input`)?.focus();
      return;
    }
    if (m.block && m.block !== this.block.id) this.openBlock(m.block);
    this.show('program');
    const element = this.layouts.get(m.network)?.elements.find((e) => e.item.id === m.item);
    if (element) {
      this.editor.select({ network: m.network, series: element.series, from: element.index, to: element.index + 1 }, true);
      if (!m.arg || !this.editor.typing.open(m.network, m.item, m.arg)) this.focusEditor();
      return;
    }
    const series = this.layouts.get(m.network)?.series.find((s) => s.id === m.item);
    if (series) { this.editor.select({ network: m.network, series: series.id, from: 0, to: 0 }, true); this.focusEditor(); }
  }

  // The guide at the selected element, or where it was left.
  help() {
    this.editor.typing.close(true);
    const { item } = this.dock.current();
    this.guide.open(item ? `i-${item.type}` : undefined);
  }

  focusEditor() { $('editor').focus({ preventScroll: true }); }

  show(view) {
    document.body.dataset.view = view;
    for (const b of document.querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', String(b.dataset.show === view));
  }

  toast(text) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
  }

  undo(way) {
    this.editor.typing.close(true);
    const before = this.project.io;
    if (this.history[way]()) {
      this.refresh();
      if (JSON.stringify(before) !== JSON.stringify(this.project.io)) this.panel.rest();
    }
  }

  save() {
    this.editor.typing.close(true);
    this.download(JSON.stringify(this.project, null, 1), 'application/json', `${this.project.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'project'}.json`);
  }

  download(content, type, name) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

const app = new App();

// ---- toolbar

const quick = [['NO', 'Normally open contact (C)'], ['NC', 'Normally closed contact (X)'], ['COIL', 'Output coil (O)'], ['TON', 'On-delay timer (T)']];
$('tools').innerHTML = `${quick.map(([type, title]) => `<button class="tile" data-insert="${type}" title="${title}" aria-label="${title}">${tileIcon(type)}</button>`).join('')}
  <select id="more" aria-label="Insert another instruction"><option value="">More</option>${GROUPS.map((g) => `<optgroup label="${g}">${Object.entries(INSTRUCTIONS).filter(([, d]) => d.group === g).map(([t, d]) => `<option value="${t}">${esc(d.name)}</option>`).join('')}</optgroup>`).join('')}</select>
  <span class="sep"></span><button data-command="branch" title="Puts a parallel way around the selected elements (B)">Branch</button><button data-command="outputBranch" title="Splits the rung to a further output (V)">Output branch</button>
  <button data-command="remove" title="Removes the selection (Del)">Delete</button><span class="sep"></span><button data-command="addNetwork" title="New network below this one (N)">Network</button>`;
$('tools').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button?.dataset.command) app.editor[button.dataset.command]();
});
$('more').addEventListener('change', (e) => { const type = e.target.value; e.target.value = ''; if (type) app.editor.insert(type); });

drawPalette($('palette'));
for (const root of [$('palette'), $('tools')]) {
  root.addEventListener('pointerdown', (e) => {
    const type = e.target.closest('[data-insert]')?.dataset.insert;
    if (type && e.button === 0) app.editor.startFromPalette(e, type);
  });
  root.addEventListener('click', (e) => {
    const type = e.target.closest('[data-insert]')?.dataset.insert;
    if (!type || app.editor.dropped) return;
    app.show('program');
    app.editor.insert(type);
  });
}

$('blocks').addEventListener('click', (e) => {
  const { block, blockDelete, blockAdd } = e.target.closest('button')?.dataset ?? {};
  if (block) { app.editor.typing.close(true); app.openBlock(block); app.show('program'); }
  if (blockAdd) app.openBlock(app.change((p) => (blockAdd === 'fc' ? newFc(p) : newStartup(p))).id);
  if (blockDelete) {
    app.change((p) => { p.blocks = p.blocks.filter((b) => b.id !== blockDelete); });
    app.toast('The block is deleted. Undo brings it back.');
  }
});

// ---- height of the lower area

const setDock = (height) => {
  const px = height && Math.round(Math.max(90, Math.min(window.innerHeight - 260, height)));
  $('dock').style.height = px ? `${px}px` : '';
  remember('dock', px || '');
  if (app.dock.tab === 'trace') app.dock.view.draw();
};
if (Number(recall('dock'))) setDock(Number(recall('dock')));
$('grip').addEventListener('pointerdown', (e) => {
  const from = e.clientY + $('dock').offsetHeight;
  const move = (m) => setDock(from - m.clientY);
  const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  window.addEventListener('pointercancel', end);
  e.preventDefault();
});
$('grip').addEventListener('dblclick', () => setDock(0));
$('grip').addEventListener('keydown', (e) => {
  const by = { ArrowUp: 30, ArrowDown: -30 }[e.key];
  if (by) { e.preventDefault(); setDock($('dock').offsetHeight + by); }
});

// ---- top bar

$('examples').innerHTML = `<option value="">Examples</option>${EXAMPLES.map((e) => `<option value="${e.id}" title="${esc(e.text)}">${esc(e.title)}</option>`).join('')}`;
$('examples').addEventListener('change', (e) => {
  const example = EXAMPLES.find((x) => x.id === e.target.value);
  e.target.value = '';
  if (example && app.mayReplace()) { app.open(example.make(), { start: true }); app.show('program'); }
});
$('new').addEventListener('click', () => { if (app.mayReplace()) app.open(newProject()); });
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', async (e) => {
  const [file] = e.target.files;
  e.target.value = '';
  if (!file) return;
  try {
    const project = readProject(await file.text());
    if (app.mayReplace()) app.open(project);
  } catch (error) { app.toast(error.message); }
});
$('save').addEventListener('click', () => app.save());
$('undo').addEventListener('click', () => app.undo('undo'));
$('redo').addEventListener('click', () => app.undo('redo'));
$('load').addEventListener('click', () => app.loadAndRun());
$('projectName').addEventListener('change', (e) => app.change((p) => { p.name = e.target.value.trim() || 'Project'; }, { keepEditor: true, keepDock: true }));
const useTheme = (theme) => { document.documentElement.dataset.theme = theme; };
useTheme(recall('theme') ?? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').addEventListener('click', () => {
  useTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  remember('theme', document.documentElement.dataset.theme);
});
document.querySelector('.views').addEventListener('click', (e) => { const view = e.target.dataset?.show; if (view) app.show(view); });

document.addEventListener('keydown', (e) => {
  if (e.key === 'F1') { e.preventDefault(); app.help(); return; }
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.matches('input, textarea')) return;
  const key = e.key.toLowerCase();
  if (key === 'z') { e.preventDefault(); app.undo(e.shiftKey ? 'redo' : 'undo'); }
  if (key === 'y') { e.preventDefault(); app.undo('redo'); }
  if (key === 's') { e.preventDefault(); app.save(); }
});

document.addEventListener('pointerdown', (e) => {
  app.busy = Object.keys(app.areas).find((k) => app.areas[k].contains(e.target)) ?? null;
}, true);
// By the time of the click the target is known, so drawing is safe again.
document.addEventListener('click', () => { app.busy = null; }, true);
for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => setTimeout(() => app.flush(), 0));

$('help').addEventListener('click', () => app.guide.open());

// ---- start

app.show('program');
let kept = null;
try { kept = readProject(recall('project')); } catch { /* first visit, or nothing usable */ }
app.open(kept ?? EXAMPLES[0].make());
if (app.compiled.ok) app.loadAndRun();

let last = performance.now();
const frame = (now) => {
  app.tick(now - last);
  last = now;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);

window.plcSimulator = app;
