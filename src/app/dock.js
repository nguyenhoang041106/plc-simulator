// The area below the program: the selected element, messages, the tag table
// and a look into the controller.

import { INSTRUCTIONS, argType } from '../core/instructions.js';
import { checkTagName, fitsSize, parseAddress, resolveOperand } from '../core/operand.js';
import { blockLabel, itemsOf, newFc, retype } from '../core/program.js';
import { TYPES, formatTime, formatValue } from '../core/types.js';
import { INPUTS, OUTPUTS } from './controller.js';
import { defineTag, renameInstance, renameTag, selected, tidyOperand } from './edit.js';
import { ExerciseView } from './exercises.js';
import { esc } from './ladder.js';
import { TraceView } from './trace.js';
import { WatchView } from './watch.js';

const FAMILIES = [['NO', 'NC', 'P', 'N'], ['COIL', 'NCOIL', 'S', 'R'], ['P_TRIG', 'N_TRIG'], ['SR', 'RS'], ['TON', 'TOF', 'TP', 'TONR'], ['CTU', 'CTD', 'CTUD'], ['ADD', 'SUB', 'MUL', 'DIV', 'MOD']];
const TABS = [['element', 'Element'], ['messages', 'Messages'], ['tags', 'Tags'], ['watch', 'Watch'], ['trace', 'Trace'], ['cycle', 'Scan cycle'], ['exercises', 'Exercises']];
const TALL = ['trace', 'exercises'];
const options = (list, now) => list.map((v) => { const [value, text] = Array.isArray(v) ? v : [v, v]; return `<option value="${esc(value)}"${value === now ? ' selected' : ''}>${esc(text)}</option>`; }).join('');

export class Dock {
  constructor(app, tabs, panel) {
    this.app = app;
    this.tabs = tabs;
    this.panel = panel;
    this.tab = 'element';
    this.closed = window.innerWidth <= 560;
    this.views = { watch: new WatchView(app, panel), trace: new TraceView(app, panel), exercises: new ExerciseView(app, panel) };
    tabs.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (button?.dataset.tab) this.show(button.dataset.tab);
      if (button?.dataset.fold !== undefined) { this.closed = !this.closed; this.renderTabs(); }
    });
    panel.addEventListener('click', (e) => this.click(e));
    panel.addEventListener('change', (e) => this.changed(e));
    panel.addEventListener('keydown', (e) => this.view?.key(e));
  }

  get view() { return this.views[this.tab]; }

  show(tab) {
    this.tab = tab;
    this.closed = false;
    this.renderTabs();
    this.render();
  }

  renderTabs() {
    const { messages } = this.app.compiled;
    const errors = messages.filter((m) => m.level === 'error').length;
    const count = messages.length ? ` <span class="count ${errors ? 'error' : 'warning'}">${messages.length}</span>` : '';
    this.tabs.parentElement.classList.toggle('closed', this.closed);
    this.tabs.parentElement.classList.toggle('tall', TALL.includes(this.tab));
    this.tabs.innerHTML = `${TABS.map(([id, text]) => `<button role="tab" data-tab="${id}" aria-selected="${id === this.tab && !this.closed}">${text}${id === 'messages' ? count : ''}</button>`).join('')}<button class="fold quiet" data-fold>${this.closed ? 'Show' : 'Hide'}</button>`;
  }

  render() {
    this.renderTabs();
    // Buttons refer to the messages as shown, which may be older than the project.
    this.shown = this.app.compiled.messages;
    this.panel.innerHTML = this.view ? this.view.html() : this[this.tab]();
    this.view?.rendered();
    if (this.tab === 'tags') { this.markTags(); this.findLive(); }
    if (this.tab === 'cycle') this.paintCycle();
  }

  // ---- the selected element

  current() {
    const { app } = this;
    const net = app.cursor && app.network(app.cursor.network);
    const items = net ? selected(net, app.cursor) : [];
    return { net, items, item: items.length === 1 && !items[0].branches ? items[0] : null };
  }

  element() {
    const { app } = this;
    const { items, item } = this.current();
    if (!item) {
      return `<p>${items.length ? 'Several elements are selected. <b>Branch</b> puts a parallel way around them, <kbd>Del</kbd> removes them.' : 'Click an element to see what it does and to change it. Click a wire to choose where the next instruction goes.'}</p>
        <ul class="keys"><li><kbd>C</kbd> normally open contact</li><li><kbd>X</kbd> normally closed contact</li><li><kbd>O</kbd> output coil</li><li><kbd>T</kbd> on-delay timer</li><li><kbd>B</kbd> parallel branch around the selection</li><li><kbd>V</kbd> output branch</li><li><kbd>N</kbd> new network</li><li><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> move, with <kbd>Shift</kbd> select more</li><li><kbd>Enter</kbd> edit the operand</li><li><kbd>Del</kbd> remove</li><li><kbd>Ctrl</kbd>+<kbd>C</kbd> <kbd>X</kbd> <kbd>V</kbd> copy, cut, paste</li><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> <kbd>Y</kbd> undo, redo</li><li><kbd>F1</kbd> guide</li></ul>`;
    }
    const def = INSTRUCTIONS[item.type];
    const family = FAMILIES.find((f) => f.includes(item.type));
    const fields = [];
    if (family) fields.push(`<label>Instruction<select data-set="type">${options(family.map((t) => [t, INSTRUCTIONS[t].name]), item.type)}</select></label>`);
    if (def.types) fields.push(`<label>Data type<select data-set="dataType">${options(def.types, item.dataType)}</select></label>`);
    if (def.ops) fields.push(`<label>Comparison<select data-set="op">${options(def.ops, item.op)}</select></label>`);
    if (def.instance) fields.push(`<label>Name<input data-set="instance" value="${esc(item.instance)}"></label>`);
    if (item.type === 'CALL') fields.push(`<label>Function<select data-set="fc">${options([['', 'Choose'], ...app.project.blocks.filter((b) => b.kind === 'FC').map((b) => [blockLabel(b), `${blockLabel(b)} ${b.name}`]), ['+', 'New function']], item.fc)}</select></label>`);
    for (const a of def.args) {
      const title = a.name === 'operand' ? 'Operand' : a.name === 'edge' ? 'Edge memory bit' : a.name;
      fields.push(`<label class="wide">${title} (${argType(item, a)}${a.optional ? ', optional' : ''})<input data-set="arg" data-name="${a.name}" value="${esc(item.args[a.name])}" spellcheck="false"></label>`);
    }
    const problems = app.compiled.messages.filter((m) => m.item === item.id);
    return `<p><b>${esc(def.name)}</b>. ${esc(def.help)} <button class="link" data-guide="i-${item.type}">Example and timing</button></p>${problems.map((m) => this.message(m)).join('')}<div class="fields">${fields.join('')}</div>`;
  }

  // ---- messages

  message(m) {
    const index = this.shown.indexOf(m);
    const fix = m.undefinedTag ? `<button data-define="${index}">Define ${esc(m.undefinedTag)}</button>` : '';
    return `<div class="message"><button data-go="${index}"><span class="level ${m.level}">${m.level === 'error' ? 'Error' : 'Warning'}</span><span class="where">${esc(m.where ?? '')}</span><span>${esc(m.text)}</span></button>${fix}</div>`;
  }

  messages() {
    const { messages } = this.app.compiled;
    return messages.length ? messages.map((m) => this.message(m)).join('') : '<p>No errors and no warnings. The program can be loaded.</p>';
  }

  // ---- tags

  tags() {
    const { project } = this.app;
    const rows = project.tags.map((t, i) => `<tr data-tag="${i}"><td><input data-tag-set="name" value="${esc(t.name)}" aria-label="Name" spellcheck="false"></td><td><select data-tag-set="type" aria-label="Data type">${options(Object.keys(TYPES), t.type)}</select></td><td><input data-tag-set="address" value="${esc(t.address)}" aria-label="Address" spellcheck="false" size="8"></td><td class="live"></td><td><input data-tag-set="comment" value="${esc(t.comment)}" aria-label="Comment" size="34"></td><td><button class="quiet" data-tag-delete aria-label="Delete ${esc(t.name)}" title="Delete">✕</button></td></tr>`);
    return `<table class="tag-table"><thead><tr><th>Name</th><th>Data type</th><th>Address</th><th>Value now</th><th>Comment</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table><p><button data-tag-add>Add a tag</button></p>`;
  }

  markTags() {
    const { tags } = this.app.project;
    for (const row of this.panel.querySelectorAll('[data-tag]')) {
      const tag = tags[Number(row.dataset.tag)];
      if (!tag) continue;
      const nameProblem = checkTagName(tag.name, tags, tag);
      const address = parseAddress(tag.address);
      const addressProblem = !address ? 'No valid address' : fitsSize(address, tag.type) ? '' : `Does not have the size of ${tag.type}`;
      const mark = (field, problem) => { const el = row.querySelector(`[data-tag-set=${field}]`); el.classList.toggle('wrong', Boolean(problem)); el.title = problem || ''; };
      mark('name', nameProblem);
      mark('address', addressProblem);
    }
  }

  findLive() {
    const { app } = this;
    this.live = [...this.panel.querySelectorAll('[data-tag]')].map((row) => {
      const tag = app.project.tags[Number(row.dataset.tag)];
      const address = parseAddress(tag.address);
      return { el: row.querySelector('.live'), ref: address && fitsSize(address, tag.type) ? resolveOperand(tag.address, {}, tag.type) : null };
    });
  }

  // ---- the controller from inside

  cycle() {
    const { project } = this.app;
    const phase = (id, text) => `<span class="phase" data-phase="${id}">${text}</span>`;
    const bits = (list, area, first, second) => `<table class="bits"><tr><th>${area === 'I' ? 'Inputs' : 'Outputs'}</th>${list.map((t) => `<th>${t.key}</th>`).join('')}</tr>
      <tr><th>${first}</th>${list.map((t) => `<td data-bit="${area}T${t.key}"></td>`).join('')}</tr><tr><th>${second}</th>${list.map((t) => `<td data-bit="${area}P${t.key}"></td>`).join('')}</tr></table>`;
    return `<div class="cycle">${phase('in', '1. Read inputs')}→${phase('run', '2. Run the networks')}→${phase('out', '3. Write outputs')}<span id="phaseText"></span></div>
      <div class="halves"><div>${bits(INPUTS, 'I', 'Terminal', 'Process image')}<br>${bits(OUTPUTS, 'Q', 'Terminal', 'Process image')}</div>
      <div id="instances"></div>
      <div><b>Settings</b> <small>apply after loading</small><div class="fields">
        <label>Cycle time in ms<input type="number" min="1" max="1000" data-setting="cycleMs" value="${project.cycleMs}"></label>
        <label>Retentive from %MB0, bytes<input type="number" min="0" max="8192" data-setting="retainBytes" value="${project.retainBytes}"></label>
        <label class="check"><input type="checkbox" data-setting="clock"${project.clock ? ' checked' : ''}>Clock bits in %MB0, system bits in %MB1</label></div></div></div>`;
  }

  paintCycle() {
    const { app, panel } = this;
    const { cpu } = app;
    const mid = Boolean(cpu.work);
    const now = cpu.state !== 'RUN' ? '' : mid ? 'run' : app.held ? 'out' : '';
    for (const el of panel.querySelectorAll('[data-phase]')) el.classList.toggle('now', el.dataset.phase === now);
    panel.querySelector('#phaseText').textContent = cpu.state !== 'RUN' ? 'In STOP no scan runs and all outputs are off.' : app.held ? '' : 'Press Hold on the controller to go through a scan step by step.';
    for (const el of panel.querySelectorAll('[data-bit]')) {
      const [area, side, byte, , bit] = el.dataset.bit;
      const read = (s) => (s === 'T' ? cpu.terminals : cpu.areas)[area].read('Bool', Number(byte), Number(bit));
      const value = read(side);
      el.textContent = value ? '1' : '0';
      el.classList.toggle('one', value);
      el.classList.toggle('differs', app.held && read('T') !== read('P'));
    }
    const rows = Object.keys(cpu.instances).map((name) => {
      const i = { ...cpu.instances[name] };
      const look = (m, type) => formatValue(type, cpu.peek(`${name}.${m}`, type));
      return i.kind === 'timer'
        ? `<tr><td>${esc(name)}</td><td class="num">${look('ET', 'Time')}</td><td class="num">of ${formatTime(i.PT)}</td><td class="num">Q ${cpu.peek(`${name}.Q`) ? 1 : 0}</td></tr>`
        : `<tr><td>${esc(name)}</td><td class="num">CV ${i.CV}</td><td class="num">PV ${i.PV}</td><td class="num">QU ${Number(i.QU)} QD ${Number(i.QD)}</td></tr>`;
    });
    const html = `<table><tr><th colspan="4">Timers and counters</th></tr>${rows.join('') || '<tr><td>None in the loaded program.</td></tr>'}</table>`;
    const box = panel.querySelector('#instances');
    if (box.dataset.html !== html) { box.innerHTML = html; box.dataset.html = html; }
  }

  paint() {
    if (this.closed) return;
    this.view?.paint();
    if (this.tab === 'cycle') this.paintCycle();
    if (this.tab === 'tags') {
      for (const { el, ref } of this.live ?? []) {
        const text = ref ? formatValue(ref.type, this.app.cpu.peekRef(ref)) : '';
        if (el.textContent !== text) el.textContent = text;
      }
    }
  }

  // ---- input

  click(e) {
    const { app } = this;
    const button = e.target.closest('button');
    if (this.view) { this.view.click(button, e); return; }
    if (!button) return;
    const messages = this.shown;
    if (button.dataset.guide) app.guide.open(button.dataset.guide);
    if (button.dataset.go) app.goTo(messages[Number(button.dataset.go)]);
    if (button.dataset.define) {
      const m = messages[Number(button.dataset.define)];
      app.change((p) => defineTag(p, m.undefinedTag, m.wantType, m.direction));
      app.toast(`${m.undefinedTag} is now ${app.project.tags.at(-1).address}.`);
    }
    if (button.dataset.tagAdd !== undefined) {
      app.change((p) => {
        let n = 1;
        while (p.tags.some((t) => t.name.toLowerCase() === `tag_${n}`)) n++;
        defineTag(p, `Tag_${n}`, 'Bool', 'edge');
      });
      const input = this.panel.querySelector('tbody tr:last-child input');
      input.focus();
      input.select();
    }
    if (button.dataset.tagDelete !== undefined) {
      const index = Number(button.closest('[data-tag]').dataset.tag);
      app.change((p) => { p.tags.splice(index, 1); });
    }
  }

  changed(e) {
    const { app } = this;
    if (this.view) { this.view.changed(e.target); return; }
    const { set, name, setting, tagSet } = e.target.dataset;
    const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (tagSet) {
      const index = Number(e.target.closest('[data-tag]').dataset.tag);
      app.change((p) => {
        if (tagSet === 'name') renameTag(p, index, value.trim());
        else if (tagSet === 'address') p.tags[index].address = tidyOperand({ tags: [] }, value, '');
        else p.tags[index][tagSet] = value;
      }, { keepDock: true });
      if (tagSet === 'address') e.target.value = app.project.tags[index].address;
      this.markTags();
      this.findLive();
    } else if (setting) {
      const number = Math.round(Number(value));
      const ok = typeof value === 'boolean' || (Number.isFinite(number) && number >= Number(e.target.min) && number <= Number(e.target.max) && value !== '');
      if (!ok) { e.target.value = app.project[setting]; app.toast(`Between ${e.target.min} and ${e.target.max}, please.`); return; }
      app.change((p) => { p[setting] = typeof value === 'boolean' ? value : number; }, { keepDock: true });
      if (typeof value !== 'boolean') e.target.value = number;
    } else if (set) {
      const { item } = this.current();
      app.change((p) => {
        const target = this.find(p, item.id);
        if (set === 'type') retype(target, value, p);
        else if (set === 'instance') renameInstance(p, target, value.trim());
        else if (set === 'fc') target.fc = value === '+' ? blockLabel(newFc(p)) : value;
        else if (set === 'arg') {
          const def = INSTRUCTIONS[target.type].args.find((a) => a.name === name);
          target.args[name] = tidyOperand(p, value, argType(target, def));
        } else target[set] = value;
      }, { keepDock: set === 'arg' || set === 'instance' });
      if (set === 'arg') e.target.value = this.find(app.project, item.id).args[name];
      else if (set !== 'instance') this.panel.querySelector(`[data-set="${set}"]`)?.focus();
    }
  }

  find(project, id) {
    for (const b of project.blocks) for (const n of b.networks) for (const i of itemsOf(n.rung)) if (i.id === id) return i;
    return null;
  }
}
