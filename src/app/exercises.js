// The exercises: the list, the open one with its hints, and the result of the
// last check.

import { runChecks } from '../core/bench.js';
import { EXERCISES, LEVELS, exerciseProject, findExercise, putSolution } from '../core/exercises.js';
import { MACHINES } from '../core/machines.js';
import { programText, readProject } from '../core/program.js';
import { esc } from './ladder.js';
import { recall, remember } from './store.js';

const work = (id) => { try { return readProject(recall(`exercise-${id}`)); } catch { return null; } };

export class ExerciseView {
  constructor(app, panel) {
    this.app = app;
    this.panel = panel;
    this.solved = new Set((recall('solved') ?? '').split(' ').filter(Boolean));
    this.list = false; // the list is shown although an exercise is open
    this.hints = new Map(); // how many are shown, by exercise
    this.result = null;
  }

  get exercise() { return findExercise(this.app.project.exercise); }

  html() {
    const e = this.exercise;
    return e && !this.list ? this.one(e) : this.all(e);
  }

  all(open) {
    const rows = (level) => EXERCISES.filter((e) => e.level === level).map((e) => {
      const state = this.solved.has(e.id) ? '<span class="solved">✓ solved</span>' : e.id === open?.id ? 'open' : work(e.id) ? 'begun' : '';
      return `<li><button class="quiet" data-exercise="${e.id}"><b>${esc(e.title)}</b><small>${state}</small><span>${esc(e.task)}</span></button></li>`;
    }).join('');
    return `<p>Each exercise gives you a task, tags and wiring. <b>Check</b> tries your program out on a controller of its own and says what does not work. Your work on each one is kept in this browser. ${this.solved.size} of ${EXERCISES.length} solved.</p>
      <div class="exercise-list">${Object.entries(LEVELS).map(([level, text]) => `<section><h3>${text}</h3><ul>${rows(Number(level))}</ul></section>`).join('')}</div>`;
  }

  one(e) {
    const shown = this.hints.get(e.id) ?? 0;
    const machine = MACHINES.find((m) => m.id === e.machine);
    const hints = e.hints.slice(0, shown).map((h, i) => `<p class="clue"><b>Hint ${i + 1}.</b> ${esc(h)}</p>`).join('');
    return `<p class="row exercise-bar"><button class="primary" data-exercise-do="check">Check</button><button data-exercise-do="hint"${shown < e.hints.length ? '' : ' disabled'}>Hint ${Math.min(shown + 1, e.hints.length)} of ${e.hints.length}</button><button data-exercise-do="solution" title="Puts a solution in the place of your program. Undo brings yours back.">Show a solution</button><button data-exercise-do="over" title="Undo brings your program back.">Start over</button><button data-exercise-do="list">All exercises</button></p>
      <div class="exercise"><div><h3>${esc(e.title)}${this.solved.has(e.id) ? ' <span class="solved">✓ solved</span>' : ''}</h3>
        <p>${esc(e.task)}</p><ul>${e.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
        ${machine ? `<p><small>The machine beside the controller is the ${esc(machine.title.toLowerCase())}. Load the program and try it there.</small></p>` : ''}${hints}</div>
      <div><div class="result" role="status">${this.resultHtml(e)}</div></div></div>`;
  }

  resultHtml(e) {
    const r = this.result?.id === e.id ? this.result : null;
    if (!r) return '<p>The program does not have to be loaded for a check.</p>';
    const stale = r.text === this.app.text ? '' : '<p class="stale">The program has changed since this check.</p>';
    if (r.problem) return `${stale}<p class="verdict bad">${esc(r.problem)}</p>`;
    const bad = r.checks.filter((c) => !c.ok).length;
    const next = EXERCISES[EXERCISES.indexOf(e) + 1];
    const verdict = bad
      ? `<p class="verdict bad">${bad} of ${r.checks.length} checks failed.</p>`
      : `<p class="verdict good">All ${r.checks.length} checks passed.</p>${r.shown ? '<p>This is the solution that can be shown, so it does not count as solved.</p>' : ''}`;
    const rows = r.checks.map((c, i) => (c.ok
      ? `<li class="ok"><b>✓</b> ${esc(c.text)}</li>`
      : `<li class="bad"><b>✕</b> ${esc(c.text)}<p>${esc(c.why)}</p><details><summary>What was done</summary><ol>${c.log.map((l) => `<li><code>${l.time.toFixed(2)} s</code> ${esc(l.text)}</li>`).join('')}<li><code>${c.time.toFixed(2)} s</code> <b>${esc(c.why)}</b></li></ol></details><button data-exercise-do="trace" data-check="${i}" title="Shows what the inputs and outputs did up to this moment">Show in the trace</button></li>`)).join('');
    return `${stale}${verdict}<ul class="checks">${rows}</ul>${!bad && next ? `<p><button data-exercise="${next.id}">Next: ${esc(next.title)}</button></p>` : ''}`;
  }

  // Another exercise starts at its top, everything else stays where it was.
  rendered() {
    const shown = this.list ? '' : this.app.project.exercise;
    if (shown !== this.shown) this.panel.scrollTop = 0;
    this.shown = shown;
  }

  paint() {}
  changed() {}
  key() {}

  refresh() { this.app.draw('dock'); }

  open(id, fresh = false) {
    const { app } = this;
    if (app.project.exercise === id && !fresh) { this.list = false; this.refresh(); return; }
    if (!app.mayReplace()) return;
    this.list = false;
    this.result = null;
    app.open((!fresh && work(id)) || exerciseProject(findExercise(id)));
    app.show('program');
  }

  check(e) {
    const { app } = this;
    app.editor.typing.close(true);
    const solution = exerciseProject(e);
    putSolution(solution, e);
    this.result = { id: e.id, text: app.text, shown: programText(solution) === app.text, ...runChecks(e, app.project) };
    if (this.result.passed && !this.result.shown) { this.solved.add(e.id); remember('solved', [...this.solved].join(' ')); }
    this.refresh();
  }

  click(button) {
    const { app } = this;
    if (!button) return;
    if (button.dataset.exercise) { this.open(button.dataset.exercise); return; }
    const e = this.exercise;
    const what = button.dataset.exerciseDo;
    if (!e || !what) return;
    if (what === 'list') { this.list = true; this.refresh(); }
    if (what === 'hint') { this.hints.set(e.id, (this.hints.get(e.id) ?? 0) + 1); this.refresh(); }
    if (what === 'check') this.check(e);
    if (what === 'solution' || what === 'over') {
      app.editor.typing.close(true);
      this.result = null;
      app.change((p) => (what === 'over' ? Object.assign(p, exerciseProject(e)) : putSolution(p, e)));
      app.openBlock(app.project.blocks[0].id);
      app.panel.rest();
      app.toast(what === 'over' ? 'The exercise is as it was at the beginning. Undo brings your program back.' : 'This is one solution of several. Undo brings your program back.');
    }
    if (what === 'trace') app.showTrace(this.result.checks[Number(button.dataset.check)]);
  }
}
