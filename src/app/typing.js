// The text box that opens on an operand in the drawing, with suggestions.

import { INSTRUCTIONS, argType } from '../core/instructions.js';
import { blockLabel, itemsOf, newFc } from '../core/program.js';
import { defineTag, renameInstance, suggest, tidyOperand } from './edit.js';
import { esc } from './ladder.js';
import { fieldsOf } from './layout.js';

export class Typing {
  constructor(app) {
    this.app = app;
    this.now = null;
  }

  fields(network, itemId) {
    const e = this.app.layouts.get(network)?.elements.find((x) => x.item.id === itemId);
    return e ? { element: e, fields: fieldsOf(e.item, e) } : null;
  }

  // Opens the first field that still needs something, or the first of all.
  openFirst(network, itemId, onlyEmpty = false) {
    const found = this.fields(network, itemId);
    if (!found) return false;
    const { item } = found.element;
    const text = (f) => (f.arg.name in item.args ? item.args[f.arg.name] : item[f.arg.name]);
    const field = found.fields.find((f) => !text(f) && !f.arg.optional) ?? (onlyEmpty ? null : found.fields[0]);
    return field ? this.open(network, itemId, field.arg.name) : false;
  }

  open(network, itemId, name) {
    this.close(true);
    const found = this.fields(network, itemId);
    const field = found?.fields.find((f) => f.arg.name === name);
    const canvas = document.querySelector(`.network[data-network="${network}"] .canvas`);
    if (!field || !canvas) return false;
    const { element } = found;
    const { item } = element;
    const width = Math.max(field.w, 150);
    const shift = field.anchor === 'end' ? field.w - width : field.anchor === 'middle' ? (field.w - width) / 2 : 0;
    const box = document.createElement('div');
    box.className = 'typing';
    box.style.cssText = `left:${Math.max(0, element.x + field.x + shift)}px;top:${element.y + field.y - 1}px;width:${width}px`;
    const input = document.createElement('input');
    input.value = name in item.args ? item.args[name] : item[name];
    input.spellcheck = false;
    input.autocomplete = 'off';
    input.setAttribute('aria-label', name === 'operand' ? `Operand of ${INSTRUCTIONS[item.type].name}` : name);
    input.placeholder = field.arg.type === 'Time' ? 'for example 5s' : field.arg.type === 'name' ? 'Name' : field.arg.type === 'block' ? 'FC' : 'Tag or address';
    const list = document.createElement('ul');
    list.className = 'choices';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    box.append(input);
    canvas.append(box);
    document.body.append(list);
    this.now = { network, item, name, arg: field.arg, input, list, box, choices: [], active: -1, before: input.value };
    input.addEventListener('input', () => this.refresh());
    input.addEventListener('keydown', (e) => this.key(e));
    input.addEventListener('blur', () => { if (this.now?.input === input) this.commit(false); });
    list.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const li = e.target.closest('li');
      if (li) { this.now.active = Number(li.dataset.index); this.commit(true); }
    });
    this.refresh(true);
    input.focus();
    input.select();
    return true;
  }

  refresh(all = false) {
    const { app, now } = this;
    const text = all ? '' : now.input.value;
    if (now.arg.type === 'block') {
      now.choices = app.project.blocks.filter((b) => b.kind === 'FC').map((b) => ({ text: blockLabel(b), note: b.name }));
      now.choices.push({ text: 'New function', create: true });
    } else now.choices = now.arg.type === 'name' ? [] : suggest(app.project, text, argType(now.item, now.arg), now.arg.dir);
    // Only a brand-new name is chosen beforehand, so Enter defines it.
    const typed = now.input.value.trim();
    now.active = typed && now.choices.length === 1 && now.choices[0].define ? 0 : -1;
    this.show();
  }

  show() {
    const { list, choices, active, input } = this.now;
    list.hidden = !choices.length;
    list.innerHTML = choices.map((c, i) => `<li role="option" data-index="${i}" aria-selected="${i === active}" class="${i === active ? 'active' : ''}"><span>${c.define ? 'New tag ' : ''}${esc(c.text)}</span><small>${esc(c.define ? `${c.address} ${c.type}` : c.note ?? '')}</small></li>`).join('');
    const r = input.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    list.style.left = `${Math.max(4, Math.min(r.left, window.innerWidth - list.offsetWidth - 4))}px`;
    list.style.top = below > 160 ? `${r.bottom + 2}px` : `${Math.max(4, r.top - list.offsetHeight - 2)}px`;
    list.querySelector('.active')?.scrollIntoView?.({ block: 'nearest' });
  }

  key(e) {
    const { now } = this;
    e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = now.choices.length;
      if (n) now.active = e.key === 'ArrowDown' ? (now.active + 1) % n : (now.active <= 0 ? n : now.active) - 1;
      this.show();
    } else if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      this.commit(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      this.close(false);
      this.app.focusEditor();
    }
  }

  close(save) {
    if (save && this.now) this.commit(false);
    const { now } = this;
    this.now = null;
    now?.box.remove();
    now?.list.remove();
  }

  commit(goOn) {
    const { app, now } = this;
    if (!now) return;
    const { network, item, name, arg, input, list, box } = now;
    // Clicking elsewhere keeps the text but defines no tag for it.
    const chosen = now.choices[now.active];
    const choice = goOn || !chosen?.define ? chosen : null;
    const text = input.value;
    this.now = null;
    list.remove();
    app.change((p) => {
      const target = p.blocks.flatMap((b) => b.networks).flatMap((n) => [...itemsOf(n.rung)]).find((i) => i.id === item.id);
      if (!target) return;
      if (arg.type === 'block') target.fc = choice?.create ? blockLabel(newFc(p)) : choice ? choice.text : text.trim().toUpperCase();
      else if (arg.type === 'name') renameInstance(p, target, text.trim());
      else {
        if (choice?.define) defineTag(p, choice.text, choice.type, arg.dir);
        target.args[name] = choice ? choice.text : tidyOperand(p, text, argType(target, arg));
      }
    });
    box.remove();
    if (!goOn) return;
    const found = this.fields(network, item.id);
    const rest = found ? found.fields.slice(found.fields.findIndex((f) => f.arg.name === name) + 1) : [];
    const next = rest.find((f) => f.arg.name in found.element.item.args && !found.element.item.args[f.arg.name] && !f.arg.optional);
    if (next) this.open(network, item.id, next.arg.name);
    else app.focusEditor();
  }
}
