// The controller on the right: operating state, terminals with their buttons,
// switches and lamps, and the controls for simulated time.

import { ANALOG_MAX } from '../core/cpu.js';
import { MACHINES, isSensor, keyOf } from '../core/machines.js';
import { usedTerminals } from './edit.js';
import { esc } from './ladder.js';

const WIRING = [
  ['button', false, 'NO button'],
  ['button', true, 'NC button'],
  ['switch', false, 'Switch'],
  ['switch', true, 'Switch, starts closed'],
];
const bits = (area, count) => Array.from({ length: count }, (_, i) => ({ byte: i >> 3, bit: i & 7, key: `${i >> 3}.${i & 7}`, address: `%${area}${i >> 3}.${i & 7}` }));
export const INPUTS = bits('I', 14);
export const OUTPUTS = bits('Q', 10);

export const wiringOf = (project, key) => project.io[key] ?? { mode: 'switch', nc: false };

// The entry of the machine for this terminal, if a sensor is connected to it.
const wiredTo = (project) => MACHINES.find((m) => m.id === project.machine)?.io ?? [];
export const sensorAt = (project, key) => wiredTo(project).find((i) => isSensor(i) && keyOf(i.address) === key);

export class ControllerPanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.all = { I: false, Q: false };
    this.pressed = new Map();
    this.latched = new Set();
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('change', (e) => this.changed(e));
    root.addEventListener('input', (e) => { if (e.target.dataset.analog) this.slide(Number(e.target.dataset.analog), Number(e.target.value)); });
    root.addEventListener('pointerdown', (e) => {
      const key = e.target.closest('[data-press]')?.dataset.press;
      if (!key || e.button !== 0) return;
      if (e.shiftKey) { this.toggleLatch(key); return; }
      if (this.latched.has(key)) { this.toggleLatch(key); return; }
      this.hold(key, e.pointerId);
    });
    const release = (e) => { for (const [key, id] of this.pressed) if (id === e.pointerId) this.release(key); };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', () => { for (const key of [...this.pressed.keys()]) this.release(key); });
    root.addEventListener('keydown', (e) => {
      const key = e.target.dataset?.press;
      if (!key || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault();
      if (!e.repeat) { if (e.shiftKey || this.latched.has(key)) this.toggleLatch(key); else this.hold(key, 'key'); }
    });
    root.addEventListener('keyup', (e) => {
      const key = e.target.dataset?.press;
      if (key && this.pressed.get(key) === 'key') this.release(key);
    });
  }

  // Every input goes to its state at rest.
  rest() {
    this.pressed.clear();
    this.latched.clear();
    const { app } = this;
    for (const i of INPUTS) app.setInput(i.key, wiringOf(app.project, i.key).nc);
    app.cpu.setAnalog(0, 0);
    app.cpu.setAnalog(1, 0);
    app.plant?.sense(app.cpu);
  }

  hold(key, by) {
    this.pressed.set(key, by);
    this.app.setInput(key, !wiringOf(this.app.project, key).nc);
    this.mark(key);
  }

  release(key) {
    this.pressed.delete(key);
    this.app.releaseInput(key, wiringOf(this.app.project, key).nc);
    this.mark(key);
  }

  toggleLatch(key) {
    if (this.latched.delete(key)) this.release(key);
    else { this.hold(key, 'latch'); this.latched.add(key); }
    this.mark(key);
  }

  mark(key) {
    const el = this.root.querySelector(`[data-press="${key}"]`);
    if (!el) return;
    const down = this.pressed.has(key);
    el.classList.toggle('down', down);
    el.setAttribute('aria-pressed', String(down));
    el.textContent = this.latched.has(key) ? 'Held' : 'Press';
  }

  slide(channel, value) { this.app.cpu.setAnalog(channel, value); }

  click(e) {
    const { app } = this;
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.toggle) app.setInput(button.dataset.toggle, !app.inputState(button.dataset.toggle));
    if (button.dataset.all) { this.all[button.dataset.all] = !this.all[button.dataset.all]; this.render(); }
    if (button.dataset.do) app[button.dataset.do]();
    if (button.dataset.forces !== undefined) { app.dock.show('watch'); app.show('program'); }
  }

  changed(e) {
    const { app } = this;
    if (e.target.id === 'speed') app.speed = Number(e.target.value);
    const key = e.target.dataset.wiring;
    if (!key) return;
    const [mode, nc] = WIRING[Number(e.target.value)];
    app.change((p) => { p.io[key] = { mode, nc }; });
    this.pressed.delete(key);
    this.latched.delete(key);
    app.setInput(key, nc);
    this.render();
  }

  render() {
    const { app } = this;
    const { project } = app;
    const used = usedTerminals(project);
    for (const i of wiredTo(project)) used.add(i.address);
    const nameOf = (address) => project.tags.find((t) => t.address === address);
    const list = (area, all) => (this.all[area] ? all : all.filter((t) => used.has(t.address)));
    const label = (t) => { const tag = nameOf(t.address); return `<span class="name" title="${esc([t.address, tag?.name, tag?.comment].filter(Boolean).join('  '))}"><code>${t.address}</code>${esc(tag?.name ?? '')}</span>`; };
    const inputs = list('I', INPUTS).map((t) => {
      const w = wiringOf(project, t.key);
      const what = nameOf(t.address)?.name ?? t.address;
      if (sensorAt(project, t.key)) return `<div class="io out" data-io="${t.key}"><i class="led" data-led="${t.address}"></i>${label(t)}<span class="from">Machine</span></div>`;
      const control = w.mode === 'button'
        ? `<button class="press" data-press="${t.key}" aria-pressed="false" aria-label="Press ${esc(what)}" title="Hold it down. Shift+click keeps it pressed.">Press</button>`
        : `<button class="press" data-toggle="${t.key}" aria-label="Switch ${esc(what)}"></button>`;
      return `<div class="io" data-io="${t.key}"><i class="led" data-led="${t.address}"></i>${label(t)}${control}<select class="wiring" data-wiring="${t.key}" title="What is connected to ${t.address}" aria-label="What is connected to ${t.address}">${WIRING.map(([mode, nc, text], i) => `<option value="${i}"${mode === w.mode && nc === w.nc ? ' selected' : ''}>${text}</option>`).join('')}</select></div>`;
    });
    const outputs = list('Q', OUTPUTS).map((t) => `<div class="io out"><i class="led" data-led="${t.address}"></i>${label(t)}<span class="mono" data-text="${t.address}"></span></div>`);
    const analog = [0, 1].filter((n) => this.all.I || used.has(`%IW${64 + n * 2}`)).map((n) => {
      const address = `%IW${64 + n * 2}`;
      return `<div class="analog"><div><span><code>${address}</code> ${esc(nameOf(address)?.name ?? '')}</span><code data-text="${address}"></code></div><input type="range"${sensorAt(project, `W${64 + n * 2}`) ? ' disabled' : ''} min="0" max="${ANALOG_MAX}" value="${app.cpu.analogIn(n)}" data-analog="${n}" aria-label="${esc(nameOf(address)?.name ?? address)}"></div>`;
    });
    const analogOut = this.all.Q || used.has('%QW80') ? `<div class="analog"><div><span><code>%QW80</code> ${esc(nameOf('%QW80')?.name ?? '')}</span><code data-text="%QW80"></code></div><div class="meter"><i data-meter></i></div></div>` : '';
    const head = (area, title) => `<h3>${title}<button data-all="${area}">${this.all[area] ? 'Only used' : 'Show all'}</button></h3>`;
    const none = '<p class="empty">The program uses none yet.</p>';
    this.root.querySelector('#cpuBox').innerHTML = `
      <div class="state"><i class="led" id="runLed"></i><span id="stateText"></span><small id="clock"></small></div>
      <div class="modes"><button data-do="runCpu" id="runButton">RUN</button><button data-do="stopCpu" id="stopButton">STOP</button><button data-do="resetMemory" title="Clears all memory, also the retentive part, and leaves the controller in STOP">Clear memory</button></div>
      <div class="steps"><button data-do="toggleHold" id="holdButton" title="Freezes the simulated time. A real controller has no such button."></button><button data-do="stepNetwork" title="Runs one network and stops there">Next network</button><button data-do="stepScan" title="Runs to the end of the scan">Whole scan</button></div>
      <div id="forceNote" hidden><b>Force active</b><span></span><button data-forces title="Opens the watch table">Show</button></div>
      <div class="where" id="where" aria-live="polite"></div>
      <div class="speed"><label for="speed">Speed</label><select id="speed">${[[10, '10 times faster'], [1, 'Real time'], [0.1, '10 times slower'], [0.02, '50 times slower']].map(([v, t]) => `<option value="${v}"${v === app.speed ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
    this.root.querySelector('#ioBox').innerHTML = `
      ${head('I', 'Inputs')}${inputs.join('')}${analog.join('') || (inputs.length ? '' : none)}
      ${head('Q', 'Outputs')}${outputs.join('')}${analogOut || (outputs.length ? '' : none)}`;
    this.leds = [...this.root.querySelectorAll('[data-led]')].map((el) => ({ el, input: el.dataset.led[1] === 'I', byte: Number(el.dataset.led[2]), bit: Number(el.dataset.led[4]) }));
    this.names = [...this.root.querySelectorAll('#ioBox code:not([data-text])')];
    this.toggles = [...this.root.querySelectorAll('[data-toggle]')];
    this.sliders = [...this.root.querySelectorAll('[data-analog]')];
    this.texts = [...this.root.querySelectorAll('[data-text]')];
    this.part = Object.fromEntries(['runLed', 'stateText', 'clock', 'where', 'holdButton', 'runButton', 'stopButton', 'forceNote'].map((id) => [id, this.root.querySelector(`#${id}`)]));
    for (const key of this.pressed.keys()) this.mark(key);
    this.paint();
  }

  paint() {
    const { app, part } = this;
    const { cpu } = app;
    if (!part) return;
    const put = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    for (const l of this.leds) l.el.classList.toggle('on', l.input ? cpu.input(l.byte, l.bit) : cpu.output(l.byte, l.bit));
    for (const t of this.toggles) {
      const on = app.inputState(t.dataset.toggle);
      put(t, on ? 'Closed' : 'Open');
      t.classList.toggle('down', on);
      t.setAttribute('aria-pressed', String(on));
    }
    for (const el of this.texts) {
      const a = el.dataset.text;
      put(el, a === '%QW80' ? String(cpu.analogOut()) : a.startsWith('%IW') ? String(cpu.analogIn(a === '%IW64' ? 0 : 1)) : cpu.output(Number(a[2]), Number(a[4])) ? 'on' : 'off');
    }
    for (const el of this.sliders) if (el.disabled) el.value = cpu.analogIn(Number(el.dataset.analog));
    const meter = this.root.querySelector('[data-meter]');
    if (meter) meter.style.width = `${Math.max(0, Math.min(100, (cpu.analogOut() / ANALOG_MAX) * 100))}%`;
    const run = cpu.state === 'RUN';
    part.forceNote.hidden = !cpu.forces.size;
    put(part.forceNote.children[1], [...cpu.forces.keys()].join(', '));
    for (const el of this.names) el.classList.toggle('forced', cpu.forces.has(el.textContent));
    part.runLed.classList.toggle('on', run);
    put(part.stateText, run ? (app.held ? 'RUN, held' : 'RUN') : cpu.program ? 'STOP' : 'STOP, no program');
    put(part.clock, `${(cpu.time / 1000).toFixed(2)} s, scan ${cpu.scanCount}`);
    put(part.where, app.where());
    put(part.holdButton, app.held ? 'Go on' : 'Hold');
    part.runButton.classList.toggle('active', run);
    part.stopButton.classList.toggle('active', !run);
  }
}
