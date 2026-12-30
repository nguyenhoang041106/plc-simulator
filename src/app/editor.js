// The program area: draws the open block and turns clicks, drags and keys
// into changes.

import { INSTRUCTIONS } from '../core/instructions.js';
import { blockLabel, copyOfNetwork, itemsOf, locate, makeItem, moveItem, newNetwork } from '../core/program.js';
import { resolveOperand } from '../core/operand.js';
import { between, branch, copy, insert, outputBranch, paste, remove, renewInstances, selected, step } from './edit.js';
import { drawNetwork, esc, liveParts, paint } from './ladder.js';
import { layoutNetwork } from './layout.js';
import { Typing } from './typing.js';

const LETTERS = { c: 'NO', x: 'NC', o: 'COIL', t: 'TON' };

export class Editor {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.typing = new Typing(app);
    this.parts = [];
    this.press = null;
    this.drag = null;
    this.clip = [];
    root.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', () => this.endDrag());
    root.addEventListener('dblclick', (e) => {
      const item = e.target.closest('[data-item]')?.dataset.item;
      if (item && !this.typing.now) this.typing.openFirst(this.app.cursor.network, item);
    });
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('change', (e) => this.changed(e));
    root.addEventListener('keydown', (e) => this.key(e));
    root.addEventListener('scroll', () => this.typing.close(true));
  }

  // ---- drawing

  render() {
    const { app, root } = this;
    const { block, project } = app;
    const problems = new Map();
    for (const m of app.compiled.messages) {
      if (!m.item) continue;
      if (!problems.has(m.item)) problems.set(m.item, []);
      problems.get(m.item).push(m);
    }
    const byName = new Map(project.tags.map((t) => [t.name.toLowerCase(), t]));
    const view = {
      tag: (text) => byName.get(String(text ?? '').toLowerCase()),
      blockName: (label) => project.blocks.find((b) => blockLabel(b) === label)?.name ?? '',
      problems: (id) => problems.get(id),
    };
    app.layouts.clear();
    const natural = block.networks.map((n) => layoutNetwork(n).width);
    const minWidth = Math.max(560, ...natural);
    const scroll = root.scrollTop;
    const about = project.about && block.kind === 'OB' && block.number === 1
      ? `<details class="about"${app.aboutOpen ? ' open' : ''}><summary>About this project</summary>${esc(project.about)}</details>` : '';
    root.innerHTML = `<div class="block-head"><strong>${blockLabel(block)}</strong><input data-block-name value="${esc(block.name)}" aria-label="Block name" maxlength="60" spellcheck="false"><span>${this.describe(block)}</span></div>${about}
      ${block.networks.map((n, i) => {
        const layout = layoutNetwork(n, { minWidth });
        app.layouts.set(n.id, layout);
        return `<section class="network" data-network="${n.id}" aria-label="Network ${i + 1}">
          <div class="net-head"><b>Network ${i + 1}</b><input data-net-title value="${esc(n.title)}" placeholder="Title" aria-label="Title of network ${i + 1}">
          ${n.comment ? '' : '<button class="quiet extra" data-net="note">Comment</button>'}<button class="quiet extra" data-net="up" title="Move up" aria-label="Move network up"${i ? '' : ' disabled'}>↑</button><button class="quiet extra" data-net="down" title="Move down" aria-label="Move network down"${i < block.networks.length - 1 ? '' : ' disabled'}>↓</button><button class="quiet extra" data-net="copy">Duplicate</button><button class="quiet" data-net="delete" title="Delete this network" aria-label="Delete network ${i + 1}">✕</button></div>
          ${n.comment ? `<textarea class="net-note" data-net-note rows="1" aria-label="Comment on network ${i + 1}">${esc(n.comment)}</textarea>` : ''}
          <div class="canvas">${drawNetwork(layout, view)}</div></section>`;
      }).join('')}<button class="add-network" data-net="add">Add a network</button>`;
    root.querySelector('.about')?.addEventListener('toggle', (e) => { app.aboutOpen = e.target.open; });
    for (const note of root.querySelectorAll('.net-note')) if (note.scrollHeight) note.style.height = `${note.scrollHeight + 2}px`;
    root.scrollTop = scroll;
    this.collect();
    this.markCursor();
  }

  describe(block) {
    if (block.kind === 'FC') return 'Runs only while a CALL box has power.';
    return block.number === 1 ? 'Runs once in every scan.' : 'Runs once when the controller goes from STOP to RUN.';
  }

  collect() {
    const { app } = this;
    const items = new Map(app.block.networks.flatMap((n) => [...itemsOf(n.rung)]).map((i) => [i.id, i]));
    const { program } = app.cpu;
    const lookup = (text, type) => {
      if (!program) return null;
      const ref = resolveOperand(text, { tags: program.tags, instances: program.instances }, type);
      return ref.error || (ref.kind === 'member' && !app.cpu.instances[ref.instance]) ? null : ref;
    };
    this.parts = app.monitoring ? [liveParts(this.root, items, lookup)] : [];
    this.paint();
  }

  paint() {
    const { app } = this;
    for (const p of this.parts) paint(p, app.monitoring ? app.cpu : null);
  }

  markCursor() {
    const { app, root } = this;
    root.querySelectorAll('.picked, .caret, .here').forEach((el) => el.classList.remove('picked', 'caret', 'here'));
    const c = app.cursor;
    const net = c && app.network(c.network);
    const box = net && root.querySelector(`[data-network="${c.network}"]`);
    if (!box) return;
    box.classList.add('here');
    if (c.from === c.to) box.querySelector(`.slot[data-series="${c.series}"][data-index="${c.from}"]`)?.classList.add('caret');
    else for (const item of itemsOf({ items: selected(net, c) })) box.querySelector(`[data-item="${item.id}"]`)?.classList.add('picked');
  }

  markRan(network) {
    this.root.querySelector('.ran')?.classList.remove('ran');
    if (!network) return;
    const el = this.root.querySelector(`[data-network="${network}"]`);
    el?.classList.add('ran');
    el?.scrollIntoView?.({ block: 'nearest' });
  }

  select(cursor, scroll = false) {
    this.app.cursor = cursor;
    this.markCursor();
    this.app.dock.tab === 'element' && this.app.dock.render();
    if (scroll) this.root.querySelector('.picked, .caret')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  // ---- commands, also used by the toolbar

  // The place for the next instruction: the cursor, or the end of the last network.
  place() {
    const { app } = this;
    if (app.cursor && app.network(app.cursor.network)) return app.cursor;
    const net = app.block.networks.at(-1);
    const end = net.rung.items.length;
    return { network: net.id, series: net.rung.id, from: end, to: end };
  }

  insert(type, at = this.place()) {
    const { app } = this;
    this.typing.close(true);
    let item;
    const next = app.change((p) => {
      item = makeItem(type, p);
      return insert(app.networkIn(p, at.network), at, item);
    });
    if (!next) { app.toast('Nothing can go there.'); return; }
    this.select(next, true);
    if (!this.typing.openFirst(at.network, item.id, true)) app.focusEditor();
  }

  run(command, failure) {
    const { app } = this;
    this.typing.close(true);
    const at = this.place();
    const next = app.change((p) => command(app.networkIn(p, at.network), at, p));
    if (next) this.select(next, true);
    else if (failure) app.toast(failure);
    app.focusEditor();
    return next;
  }

  branch() { this.run(branch, 'Select the elements that the new branch goes around, then press Branch.'); }

  outputBranch() { this.run(outputBranch, 'An output branch cannot start inside a parallel branch.'); }

  remove() { return this.run(remove); }

  copy() {
    const net = this.app.cursor && this.app.network(this.app.cursor.network);
    const clip = net ? copy(net, this.app.cursor) : [];
    if (clip.length) this.clip = clip;
    return clip.length > 0;
  }

  paste() { if (this.clip.length) this.run((net, at, p) => paste(p, net, at, this.clip), 'This cannot go there.'); }

  addNetwork(after = this.app.cursor?.network) {
    const { app } = this;
    this.typing.close(true);
    const net = app.change((p) => {
      const { networks } = app.blockIn(p);
      const n = newNetwork();
      const index = networks.findIndex((x) => x.id === after);
      networks.splice(index < 0 ? networks.length : index + 1, 0, n);
      return n;
    });
    this.select({ network: net.id, series: net.rung.id, from: 0, to: 0 }, true);
    app.focusEditor();
  }

  // ---- pointer

  down(e) {
    if (e.button !== 0 || e.target.closest('input, textarea, button, summary, .typing')) return;
    const net = e.target.closest('.network');
    this.typing.close(true);
    if (!net) return;
    const slot = e.target.closest('.slot');
    this.press = {
      x: e.clientX, y: e.clientY, shift: e.shiftKey, touch: e.pointerType === 'touch', network: net.dataset.network,
      item: e.target.closest('[data-item]')?.dataset.item, arg: e.target.closest('[data-arg]')?.dataset.arg,
      slot: slot && { series: slot.dataset.series, index: Number(slot.dataset.index) },
    };
  }

  startFromPalette(e, type) {
    this.typing.close(true);
    this.press = { x: e.clientX, y: e.clientY, type, touch: e.pointerType === 'touch' };
  }

  move(e) {
    const { press } = this;
    if (!press || press.touch || (!press.item && !press.type)) return;
    if (!this.drag) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      const net = press.item && this.app.network(press.network);
      const type = press.type ?? locate(net, press.item)?.item.type;
      const ghost = document.createElement('div');
      ghost.className = 'ghost';
      ghost.textContent = INSTRUCTIONS[type].label ?? INSTRUCTIONS[type].name;
      document.body.append(ghost);
      document.body.classList.add('dragging');
      this.drag = { ghost, target: null };
    }
    this.drag.ghost.style.left = `${e.clientX + 12}px`;
    this.drag.ghost.style.top = `${e.clientY + 10}px`;
    this.aim(e);
  }

  aim(e) {
    const net = document.elementFromPoint(e.clientX, e.clientY)?.closest('.network');
    let best = null;
    for (const el of net?.querySelectorAll('.slot') ?? []) {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(r.x + r.width / 2 - e.clientX, (r.y + r.height / 2 - e.clientY) * 1.4);
      if (!best || d < best.d) best = { d, el };
    }
    this.root.querySelector('.slot.target')?.classList.remove('target');
    best?.el.classList.add('target');
    this.drag.target = best && { network: net.dataset.network, series: best.el.dataset.series, from: Number(best.el.dataset.index), to: Number(best.el.dataset.index) };
  }

  endDrag() {
    this.drag?.ghost.remove();
    document.body.classList.remove('dragging');
    this.root.querySelector('.slot.target')?.classList.remove('target');
    const { press, drag } = this;
    this.press = null;
    this.drag = null;
    return { press, drag };
  }

  up(e) {
    if (!this.press || e.button > 0) return;
    const { app } = this;
    const { press, drag } = this.endDrag();
    app.flush();
    if (drag) {
      this.dropped = true;
      setTimeout(() => { this.dropped = false; }, 0);
      const { target } = drag;
      if (!target) return;
      if (press.type) this.insert(press.type, target);
      else {
        const ok = app.change((p) => moveItem(app.networkIn(p, press.network), press.item, app.networkIn(p, target.network), target.series, target.from));
        if (!ok) app.toast('It cannot go there.');
        const net = app.network(target.network);
        const at = net && locate(net, press.item);
        if (at) this.select({ network: net.id, series: at.series.id, from: at.index, to: at.index + 1 });
        app.focusEditor();
      }
      return;
    }
    if (press.type) return;
    const net = app.network(press.network);
    if (!net) return;
    if (press.item) {
      const at = locate(net, press.item);
      if (!at) return;
      const c = app.cursor;
      const old = press.shift && c?.network === net.id && selected(net, c)[0];
      this.select((old && between(net, old.id, press.item)) || { network: net.id, series: at.series.id, from: at.index, to: at.index + 1 });
      if (press.arg && !press.shift) { this.typing.open(net.id, press.item, press.arg); return; }
    } else if (press.slot) this.select({ network: net.id, series: press.slot.series, from: press.slot.index, to: press.slot.index });
    else {
      const last = app.layouts.get(net.id).slots.filter((s) => s.series === net.rung.id).at(-1);
      this.select({ network: net.id, series: net.rung.id, from: last.index, to: last.index });
    }
    app.focusEditor();
  }

  click(e) {
    const { app } = this;
    const button = e.target.closest('[data-net]');
    if (!button) return;
    const id = button.closest('.network')?.dataset.network;
    const act = button.dataset.net;
    if (act === 'add') { this.addNetwork(app.block.networks.at(-1).id); return; }
    if (act === 'note') {
      app.change((p) => { app.networkIn(p, id).comment = 'Comment'; });
      const note = this.root.querySelector(`[data-network="${id}"] textarea`);
      note.focus();
      note.select();
      return;
    }
    const next = app.change((p) => {
      const { networks } = app.blockIn(p);
      const i = networks.findIndex((n) => n.id === id);
      if (i < 0) return null;
      if (act === 'delete') {
        networks.splice(i, 1);
        if (!networks.length) networks.push(newNetwork());
        return networks[Math.min(i, networks.length - 1)];
      }
      if (act === 'copy') {
        const n = copyOfNetwork(networks[i]);
        networks.splice(i + 1, 0, n); // first, so that each new name sees the ones before it
        renewInstances(p, n.rung.items);
        return n;
      }
      const [n] = networks.splice(i, 1);
      networks.splice(act === 'up' ? i - 1 : i + 1, 0, n);
      return n;
    });
    if (next) this.select({ network: next.id, series: next.rung.id, from: 0, to: 0 }, true);
    app.focusEditor();
  }

  changed(e) {
    const { app } = this;
    const el = e.target;
    const id = el.closest('.network')?.dataset.network;
    const { value } = el;
    // The page already shows these texts, so only the project needs them.
    if (el.dataset.blockName !== undefined) app.change((p) => { app.blockIn(p).name = value.trim(); }, { keepEditor: true });
    if (el.dataset.netTitle !== undefined) app.change((p) => { app.networkIn(p, id).title = value.trim(); }, { keepEditor: true });
    if (el.dataset.netNote !== undefined) app.change((p) => { app.networkIn(p, id).comment = value.trim(); });
  }

  // ---- keys

  key(e) {
    if (e.target !== this.root) {
      if (e.key === 'Enter' && e.target.matches('input[data-net-title], input[data-block-name]')) { e.target.blur(); this.app.focusEditor(); }
      return;
    }
    const { app } = this;
    const arrow = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
    const letter = e.key.toLowerCase();
    const done = () => e.preventDefault();
    if (arrow && plain) {
      done();
      if (e.shiftKey && (arrow === 'left' || arrow === 'right')) this.extend(arrow);
      else this.go(arrow);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && plain) {
      done();
      if (!app.cursor) return;
      const net = app.network(app.cursor.network);
      if (app.cursor.from === app.cursor.to && !net.rung.items.length && app.block.networks.length > 1) {
        this.root.querySelector(`[data-network="${net.id}"] [data-net=delete]`).click();
      } else this.remove();
    } else if ((e.key === 'Enter' || e.key === 'F2') && plain) {
      done();
      const { net, item } = app.dock.current();
      if (item) this.typing.openFirst(net.id, item.id);
    } else if (e.key === 'Escape') this.select(null);
    else if ((e.ctrlKey || e.metaKey) && !e.altKey && 'cxv'.includes(letter)) {
      if (letter === 'c' && this.copy()) done();
      if (letter === 'x' && this.copy()) { done(); this.remove(); }
      if (letter === 'v' && this.clip.length) { done(); this.paste(); }
    } else if (plain && !e.repeat) {
      if (LETTERS[letter]) { done(); this.insert(LETTERS[letter]); }
      if (letter === 'b') { done(); this.branch(); }
      if (letter === 'v') { done(); this.outputBranch(); }
      if (letter === 'n') { done(); this.addNetwork(); }
    }
  }

  extend(arrow) {
    const { app } = this;
    const c = app.cursor;
    const net = c && app.network(c.network);
    if (!net) return;
    const { length } = selected(net, { ...c, from: 0, to: Infinity });
    this.select(arrow === 'right' ? { ...c, to: Math.min(length, c.to + 1) } : { ...c, from: Math.max(0, c.from - 1) }, true);
  }

  go(arrow) {
    const { app } = this;
    const { networks } = app.block;
    const c = app.cursor && app.network(app.cursor.network) ? app.cursor : null;
    if (!c) { this.select({ network: networks[0].id, series: networks[0].rung.id, from: 0, to: 0 }, true); return; }
    const net = app.network(c.network);
    let next = step(net, app.layouts.get(net.id), c, arrow);
    const other = networks[networks.indexOf(net) + (arrow === 'down' ? 1 : arrow === 'up' ? -1 : 0)];
    if (!next && other && other !== net) next = { network: other.id, series: other.rung.id, from: 0, to: 0 };
    if (next) this.select(next, true);
  }
}
