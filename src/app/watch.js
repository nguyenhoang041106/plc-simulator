// The watch table: values from anywhere in the controller, changed once or,
// for the terminals, forced.

import { MEMBERS, parseAddress } from '../core/operand.js';
import { formatValue } from '../core/types.js';
import { SHOWS, look, modify, readValue } from '../core/watch.js';
import { allArgs, tidyOperand } from './edit.js';
import { esc } from './ladder.js';

export const operandList = (id, app) => {
  const names = app.project.tags.map((t) => t.name);
  for (const [name, kind] of Object.entries(app.cpu.program?.instances ?? {})) names.push(...Object.keys(MEMBERS[kind]).map((m) => `${name}.${m}`));
  return `<datalist id="${id}">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`;
};

export class WatchView {
  constructor(app, panel) {
    this.app = app;
    this.panel = panel;
  }

  html() {
    const { app } = this;
    const rows = app.project.watch.map((w, i) => `<tr data-watch="${i}">
      <td><input data-watch-set="operand" value="${esc(w.operand)}" list="watchNames" aria-label="Operand" spellcheck="false"></td>
      <td><select data-watch-set="show" aria-label="Show as">${Object.entries(SHOWS).map(([v, t]) => `<option value="${v}"${v === w.show ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
      <td class="live"></td>
      <td class="new"><input data-watch-set="value" value="${esc(w.value)}" size="9" aria-label="New value" spellcheck="false"><button data-watch-do="modify" title="Writes the new value once">Modify</button></td>
      <td><button data-watch-do="force" title="Holds the terminal at the new value until the force is removed">Force</button></td>
      <td><button class="quiet" data-watch-do="delete" aria-label="Delete this row" title="Delete">✕</button></td></tr>`);
    return `${operandList('watchNames', app)}<div id="forceList"></div>
      ${rows.length ? `<table class="tag-table"><thead><tr><th>Operand</th><th>Show as</th><th>Value now</th><th>New value</th><th></th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table>` : '<p>A watch table shows values while the controller runs, also ones that no network shows. <b>Modify</b> writes a value once, and the program may write over it in the next scan. <b>Force</b> holds an input or output terminal at a value whatever happens.</p>'}
      <p class="row"><button data-watch-do="add">Add a row</button><button data-watch-do="fill" title="Adds a row for every operand of the program that has none yet">Add what the program uses</button></p>`;
  }

  rendered() {
    this.rows = [...this.panel.querySelectorAll('[data-watch]')].map((el) => ({ el, live: el.querySelector('.live'), modify: el.querySelector('[data-watch-do=modify]'), force: el.querySelector('[data-watch-do=force]') }));
    this.forced = null;
    this.paint();
  }

  paint() {
    const { app } = this;
    this.rows.forEach((r, i) => {
      const w = app.project.watch[i];
      if (!w) return;
      const now = look(w, app.project, app.cpu);
      const text = now.error ?? now.text;
      if (r.live.textContent !== text) r.live.textContent = text;
      r.live.classList.toggle('wrong', Boolean(now.error));
      r.modify.disabled = now.error !== undefined || now.ref.kind === 'member' || now.ref.area === 'I';
      r.modify.title = now.ref?.area === 'I' ? 'Inputs are read again in every scan. Force the terminal instead.' : 'Writes the new value once';
      r.force.disabled = !now.terminal;
      r.el.classList.toggle('forced', app.cpu.forces.has(now.terminal));
    });
    const list = [...app.cpu.forces].map(([address, f]) => `${address}=${f.value}`).join();
    if (list !== this.forced) { this.forced = list; this.panel.querySelector('#forceList').innerHTML = this.forceList(); }
  }

  forceList() {
    const { cpu, project } = this.app;
    if (!cpu.forces.size) return '';
    const items = [...cpu.forces].map(([address, f]) => {
      const name = project.tags.find((t) => t.address === address)?.name ?? '';
      return `<li><code>${address}</code> ${esc(name)} <b>${formatValue(f.type, f.value)}</b><button class="quiet" data-unforce="${address}" title="Remove this force" aria-label="Remove the force on ${address}">✕</button></li>`;
    });
    return `<div class="forces"><b>Forced</b><ul>${items.join('')}</ul><button data-unforce="all">Remove all</button></div>`;
  }

  click(button) {
    const { app } = this;
    if (!button) return;
    const { watchDo, unforce } = button.dataset;
    if (unforce) {
      if (unforce === 'all') app.cpu.unforceAll(); else app.cpu.unforce(unforce);
      app.stateChanged();
      return;
    }
    if (!watchDo) return;
    const index = Number(button.closest('[data-watch]')?.dataset.watch);
    if (watchDo === 'add') {
      app.change((p) => { p.watch.push({ operand: '', show: '', value: '' }); });
      this.panel.querySelector('tbody tr:last-child input')?.focus();
    }
    if (watchDo === 'fill') this.fill();
    if (watchDo === 'delete') app.change((p) => { p.watch.splice(index, 1); });
    if (watchDo === 'modify') this.modify(index);
    if (watchDo === 'force') this.force(index);
  }

  fill() {
    const { app } = this;
    const have = new Set(app.project.watch.map((w) => w.operand.toLowerCase()));
    const add = [];
    for (const operand of allArgs(app.project)) {
      const key = operand.toLowerCase();
      const known = parseAddress(operand) || app.project.tags.some((t) => t.name.toLowerCase() === key) || /^[^#]+\.\D+$/.test(operand);
      if (known && !have.has(key)) { have.add(key); add.push({ operand, show: '', value: '' }); }
    }
    if (add.length) app.change((p) => { p.watch = [...p.watch, ...add].slice(0, 100); });
    else app.toast('Every operand of the program is in the table.');
  }

  modify(index) {
    const { app } = this;
    const row = app.project.watch[index];
    const problem = modify(row, app.project, app.cpu, row.value);
    if (problem) app.toast(problem); else app.stateChanged();
  }

  force(index) {
    const { app } = this;
    const row = app.project.watch[index];
    const { ref, terminal } = look(row, app.project, app.cpu);
    const { value, error } = readValue(row.value, ref.type);
    if (error) { app.toast(error); return; }
    // The controller keeps forced words as they are stored.
    app.cpu.force(terminal, ref.type === 'Bool' ? value : (value << 16) >> 16);
    app.stateChanged();
  }

  changed(el) {
    const { app } = this;
    const field = el.dataset.watchSet;
    if (!field) return;
    const index = Number(el.closest('[data-watch]').dataset.watch);
    app.change((p) => { p.watch[index][field] = field === 'operand' ? tidyOperand(p, el.value, '') : el.value.trim(); }, { keepDock: true, keepEditor: true });
    el.value = app.project.watch[index][field];
    this.paint();
  }

  key(e) {
    if (e.key !== 'Enter' || e.target.dataset.watchSet !== 'value') return;
    this.changed(e.target);
    const index = Number(e.target.closest('[data-watch]').dataset.watch);
    if (!this.rows[index].modify.disabled) this.modify(index);
    else if (!this.rows[index].force.disabled) this.app.toast('Inputs are read again in every scan. Press Force to hold this one.');
  }
}
