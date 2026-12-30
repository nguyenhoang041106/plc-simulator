// The machine beside the controller: its picture, what a person can do to it,
// and faults that can be switched on.

import { MACHINES } from '../core/machines.js';
import { useMachine } from '../core/wiring.js';
import { esc } from './ladder.js';
import { SCENES } from './scenes.js';

export class MachinePanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.open = {};
    root.addEventListener('change', (e) => this.changed(e));
    root.addEventListener('input', (e) => { if (e.target.dataset.slide) app.plant.control(e.target.dataset.slide, Number(e.target.value)); });
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('toggle', (e) => { if (e.target.dataset?.fold) this.open[e.target.dataset.fold] = e.target.open; }, true);
  }

  changed(e) {
    const { app } = this;
    if (e.target.id === 'machineSelect') app.change((p) => useMachine(p, e.target.value));
    if (e.target.dataset.fault) { app.plant.fail(e.target.dataset.fault, e.target.checked); app.plant.sense(app.cpu); this.showFaults(); }
  }

  click(e) {
    const { app } = this;
    const button = e.target.closest('button');
    if (!button) return;
    if (button.dataset.repair !== undefined) app.repair();
    const id = button.dataset.control;
    if (!id) return;
    const why = app.plant.control(id, !app.plant.settings[id]);
    if (why) app.toast(why);
    app.plant.sense(app.cpu);
    this.paint();
  }

  render() {
    const { app, root } = this;
    const { plant } = app;
    const pick = `<div class="machine-head"><label for="machineSelect">Machine</label><select id="machineSelect"><option value="">None, terminals only</option>${MACHINES.map((m) => `<option value="${m.id}"${m.id === plant?.def.id ? ' selected' : ''}>${esc(m.title)}</option>`).join('')}</select></div>`;
    this.parts = null;
    if (!plant) { root.innerHTML = pick; return; }
    const { def } = plant;
    const controls = def.controls.map((c) => (c.kind === 'slider'
      ? `<label class="slide">${esc(c.text)}<input type="range" min="0" max="100" value="${plant.settings[c.id]}" data-slide="${c.id}"></label>`
      : `<button data-control="${c.id}"${c.kind === 'toggle' ? ' aria-pressed="false"' : ''}>${esc(c.text)}</button>`));
    const fold = (id, title, body) => `<details data-fold="${id}"${this.open[id] ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
    root.innerHTML = `${pick}<div class="picture"><svg viewBox="0 0 320 200" role="img" aria-label="${esc(def.title)}. ${esc(def.text)}">${SCENES[def.id].draw()}</svg><div data-broken></div></div>
      ${controls.length ? `<div class="controls">${controls.join('')}</div>` : ''}
      ${fold('facts', 'How this machine behaves', `<ul>${def.facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`)}
      ${fold('faults', 'Faults <span data-faults></span>', def.faults.map((f) => `<label class="fault"><input type="checkbox" data-fault="${f.id}"${plant.has(f.id) ? ' checked' : ''}>${esc(f.text)}</label>`).join(''))}`;
    this.parts = Object.fromEntries([...root.querySelectorAll('[data-p]')].map((el) => [el.dataset.p, el]));
    this.broken = null;
    this.showFaults();
    this.paint();
  }

  showFaults() {
    const n = this.app.plant.faults.size;
    this.root.querySelector('[data-faults]').textContent = n ? `(${n} on)` : '';
  }

  paint() {
    const { plant } = this.app;
    if (!plant || !this.parts) return;
    SCENES[plant.def.id].paint((name) => this.parts[name], { state: plant.state, q: plant.q, broken: plant.broken, has: (f) => plant.has(f) }, performance.now());
    if (this.broken !== plant.broken) {
      this.broken = plant.broken;
      this.root.querySelector('[data-broken]').innerHTML = plant.broken ? `<div class="broken" role="alert"><span>${esc(plant.broken)}</span><button data-repair>Repair</button></div>` : '';
    }
    for (const c of plant.def.controls) {
      if (c.kind !== 'toggle') continue;
      const el = this.root.querySelector(`[data-control="${c.id}"]`);
      el.setAttribute('aria-pressed', String(Boolean(plant.settings[c.id])));
    }
  }
}
