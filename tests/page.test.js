// Runs the built page in jsdom. There is no layout there, so clicks go to
// elements directly and time is advanced by calling tick().

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';
import { network, or } from '../src/core/rungs.js';

let html;
before(() => {
  execFileSync(process.execPath, ['tools/build.mjs'], { stdio: 'ignore' });
  html = readFileSync('plc-simulator.html', 'utf8');
});

function page(stored, width = 1280) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => errors.push(e));
  const { window } = new JSDOM(html, {
    url: 'https://localhost/', runScripts: 'dangerously', virtualConsole,
    beforeParse(w) {
      w.requestAnimationFrame = () => 0;
      w.innerWidth = width;
      w.confirm = () => true;
      w.eval('window.structuredClone = (x) => JSON.parse(JSON.stringify(x))'); // jsdom has none
      if (stored) w.localStorage.setItem('plc-simulator-project', stored);
    },
  });
  const { document, plcSimulator: app } = window;
  const $ = (q) => document.querySelector(q);
  const click = (el) => { assert.ok(el, 'nothing to click'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true })); };
  const pointer = (el, type, more = {}) => el.dispatchEvent(Object.assign(new window.MouseEvent(type, { bubbles: true, button: 0, ...more }), { pointerId: 1 }));
  const key = (el, name, more = {}) => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more }));
  const change = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('change', { bubbles: true })); };
  const type = (value) => {
    const input = $('.typing input');
    assert.ok(input, 'no operand is open');
    input.value = value;
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
    key(input, 'Enter');
  };
  const run = (ms) => { for (let t = 0; t < ms; t += 50) app.tick(50); };
  const editorKey = (name, more) => key($('#editor'), name, more);
  assert.deepEqual(errors, []);
  return { window, document, app, $, click, pointer, key, editorKey, change, type, run, errors };
}
const example = (p, id) => p.change(p.$('#examples'), id);

test('opens with a running example', () => {
  const p = page();
  assert.equal(p.$('#projectName').value, 'Motor with start and stop');
  p.run(100);
  assert.equal(p.$('#stateText').textContent, 'RUN');
  assert.equal(p.app.cpu.output(0, 0), false);
});

test('a push button works the motor, and the drawing shows it', () => {
  const p = page();
  p.run(100);
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown');
  p.run(50);
  p.pointer(p.window, 'pointerup');
  p.run(50);
  assert.equal(p.app.cpu.input(0, 0), false);
  assert.equal(p.app.cpu.output(0, 0), true);
  assert.ok(p.$('[data-led="%Q0.0"]').classList.contains('on'));
  assert.equal(p.$('.network .element.coil .value').textContent, 'TRUE');
  p.pointer(p.$('[data-press="0.1"]'), 'pointerdown');
  p.run(50);
  assert.equal(p.app.cpu.output(0, 0), false);
});

test('a press shorter than a scan is still seen', () => {
  const p = page();
  p.app.speed = 0.02;
  p.run(1000);
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown');
  p.pointer(p.window, 'pointerup');
  p.app.speed = 1;
  p.run(100);
  assert.equal(p.app.cpu.output(0, 0), true);
  assert.equal(p.app.cpu.input(0, 0), false);
});

test('shift and click keeps a button pressed', () => {
  const p = page();
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown', { shiftKey: true });
  p.pointer(p.window, 'pointerup');
  p.run(100);
  assert.equal(p.app.cpu.input(0, 0), true);
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown');
  p.pointer(p.window, 'pointerup');
  p.run(100);
  assert.equal(p.app.cpu.input(0, 0), false);
});

test('a program built from nothing with the keyboard', () => {
  const p = page();
  p.click(p.$('#new'));
  assert.equal(p.document.activeElement, p.$('#editor'));
  p.editorKey('c');
  p.type('Go');
  assert.equal(p.app.project.tags[0].address, '%I0.0');
  p.editorKey('t');
  p.type('2s');
  p.editorKey('o');
  p.type('Fan');
  assert.equal(p.app.compiled.messages.length, 0);
  assert.equal(p.app.project.tags[1].address, '%Q0.0');
  p.click(p.$('#load'));
  p.click(p.$('[data-toggle="0.0"]'));
  p.run(1900);
  assert.equal(p.app.cpu.output(0, 0), false);
  p.run(200);
  assert.equal(p.app.cpu.output(0, 0), true);
  p.editorKey('Delete');
  assert.equal(p.app.project.blocks[0].networks[0].rung.items.length, 2);
});

test('an edit is loaded only when asked', () => {
  const p = page();
  p.run(50);
  assert.equal(p.$('#sync').textContent, 'The controller has this program');
  const nc = [...p.document.querySelectorAll('.element.contact')][1];
  p.pointer(nc, 'pointerdown');
  p.pointer(nc, 'pointerup');
  p.change(p.$('[data-set=type]'), 'NC');
  assert.equal(p.$('#sync').textContent, 'Changes are not loaded');
  p.run(50);
  assert.equal(p.document.querySelectorAll('.wire.on').length, 0, 'no monitoring of a program that is not loaded');
  p.click(p.$('#undo'));
  assert.equal(p.$('#sync').textContent, 'The controller has this program');
  p.run(50);
  assert.ok(p.document.querySelectorAll('.wire.on').length > 0);
});

test('errors stop loading, lead to the place and can be fixed there', () => {
  const p = page();
  p.click(p.$('#new'));
  p.app.editor.insert('COIL');
  p.key(p.$('.typing input'), 'Escape');
  p.click(p.$('#load'));
  assert.equal(p.app.cpu.state, 'STOP');
  assert.match(p.$('#toast').textContent, /one error/);
  p.click(p.$('[data-go="0"]'));
  const input = p.$('.typing input');
  input.value = 'Lamp';
  input.dispatchEvent(new p.window.Event('input', { bubbles: true }));
  input.dispatchEvent(new p.window.Event('blur'));
  assert.equal(p.app.project.tags.length, 0, 'leaving the box defines nothing');
  assert.match(p.$('#panel').textContent, /Lamp/);
  p.click(p.$('[data-define]'));
  assert.equal(p.app.project.tags.map((t) => t.address).join(), '%Q0.0');
  assert.equal(p.app.compiled.ok, true);
});

test('single steps show that outputs are written at the end', () => {
  const p = page();
  p.run(50);
  p.click(p.$('[data-do=stepScan]'));
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown', { shiftKey: true });
  p.click(p.$('[data-do=stepNetwork]'));
  assert.match(p.$('#where').textContent, /OB1, network 1 is done/);
  assert.equal(p.app.cpu.areas.Q.read('Bool', 0, 0), true);
  assert.equal(p.app.cpu.output(0, 0), false);
  assert.ok(p.$('.network.ran'));
  p.click(p.$('#tabs [data-tab=cycle]'));
  assert.ok(p.$('[data-bit="QT0.0"]').classList.contains('differs'));
  p.click(p.$('[data-do=stepScan]'));
  assert.equal(p.app.cpu.output(0, 0), true);
  p.run(500);
  assert.ok(p.app.held, 'time stands still');
  p.click(p.$('#holdButton'));
  const { scanCount } = p.app.cpu;
  p.run(100);
  assert.ok(p.app.cpu.scanCount > scanCount);
});

test('every example opens, runs and shows every tab', () => {
  const p = page();
  for (const o of [...p.$('#examples').options].slice(1)) {
    example(p, o.value);
    p.run(300);
    assert.equal(p.app.cpu.state, 'RUN', o.value);
    for (const tab of ['element', 'messages', 'tags', 'cycle']) { p.click(p.$(`#tabs [data-tab=${tab}]`)); p.run(50); }
    for (const b of p.app.project.blocks) p.app.openBlock(b.id);
  }
  assert.deepEqual(p.errors, []);
});

test('the tag table renames everywhere and marks what is wrong', () => {
  const p = page();
  p.click(p.$('#tabs [data-tab=tags]'));
  p.change(p.$('[data-tag="0"] [data-tag-set=name]'), 'Go');
  assert.equal(p.app.compiled.ok, true);
  assert.match(p.$('#editor').textContent, /Go/);
  p.change(p.$('[data-tag="0"] [data-tag-set=address]'), 'i0.99');
  assert.ok(p.$('[data-tag="0"] [data-tag-set=address]').classList.contains('wrong'));
  p.change(p.$('[data-tag="0"] [data-tag-set=address]'), 'i0.5');
  assert.equal(p.app.project.tags[0].address, '%I0.5');
});

test('the project is kept between visits, and a broken one is not fatal', () => {
  const p = page();
  p.change(p.$('#projectName'), 'Mine');
  const kept = p.window.localStorage.getItem('plc-simulator-project');
  assert.equal(page(kept).$('#projectName').value, 'Mine');
  assert.equal(page('{"nonsense":').$('#projectName').value, 'Motor with start and stop');
});

test('names from a file cannot add markup to the page', () => {
  const p = page();
  const bad = JSON.parse(p.window.localStorage.getItem('plc-simulator-project'));
  const evil = '<img src=x class="evil">';
  bad.name = evil;
  bad.about = evil;
  bad.tags[0].name = evil;
  bad.tags[0].comment = evil;
  bad.blocks[0].name = evil;
  bad.blocks[0].networks[0].title = evil;
  bad.blocks[0].networks[0].comment = evil;
  for (const n of bad.blocks[0].networks) n.rung.items.forEach((i) => { if (i.args?.operand) i.args.operand = evil; });
  const q = page(JSON.stringify(bad));
  for (const tab of ['element', 'messages', 'tags', 'cycle']) q.click(q.$(`#tabs [data-tab=${tab}]`));
  assert.equal(q.$('.evil'), null);
});

test('a click that also ends typing still finds its button', () => {
  const p = page();
  const title = p.$('[data-net-title]');
  const comment = [...p.document.querySelectorAll('[data-net=note]')][0];
  title.focus();
  p.app.editor.insert('NO');
  assert.ok(p.$('.typing'));
  p.pointer(p.$('[data-net=note]') ?? comment, 'pointerdown');
  p.pointer(p.window, 'pointerup');
  p.click(p.$('[data-net=note]'));
  assert.equal(p.document.activeElement?.tagName, 'TEXTAREA');
});

// ---- machines

const useDoor = (p) => { p.click(p.$('#new')); p.change(p.$('#machineSelect'), 'door'); };

test('a machine brings its tags, its sensors and its buttons', () => {
  const p = page();
  useDoor(p);
  assert.equal(p.app.project.machine, 'door');
  assert.equal(p.app.project.tags.length, 9);
  assert.ok(p.$('#machine svg'));
  assert.ok(p.$('[data-press="0.0"]'), 'push button for opening');
  assert.equal(p.$('[data-press="0.3"], [data-toggle="0.3"]'), null, 'nobody can press a limit switch');
  assert.match(p.$('.io[data-io="0.3"]').textContent, /Machine/);
  assert.equal(p.app.cpu.input(0, 4), true, 'the door is closed');
  p.editorKey('z', { ctrlKey: true });
  assert.equal(p.app.project.machine, '');
  assert.equal(p.$('#machine svg'), null);
});

test('the program moves the door, a wrong program breaks it, and it can be repaired', () => {
  const p = page();
  useDoor(p);
  p.editorKey('c'); p.type('Open button');
  p.editorKey('o'); p.type('Motor up');
  p.click(p.$('#load'));
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown');
  p.run(2000);
  assert.ok(p.app.plant.state.y > 0.2 && p.app.plant.state.y < 0.5);
  p.run(8000);
  assert.match(p.$('#machine .broken').textContent, /burned out/);
  p.pointer(p.window, 'pointerup');
  p.run(100);
  p.click(p.$('[data-repair]'));
  assert.equal(p.$('#machine .broken'), null);
  assert.equal(p.app.plant.state.y, 0);
});

test('things of the machine can be moved by hand, and faults switched on', () => {
  const p = page();
  useDoor(p);
  p.click(p.$('[data-control="car"]'));
  assert.match(p.$('#toast').textContent, /not open/);
  p.app.plant.state.y = 1;
  p.click(p.$('[data-control="car"]'));
  assert.equal(p.app.plant.state.car, true);
  assert.equal(p.$('[data-control="car"]').getAttribute('aria-pressed'), 'true');
  const box = p.$('[data-fault="beam"]');
  box.checked = true;
  box.dispatchEvent(new p.window.Event('change', { bubbles: true }));
  p.click(p.$('[data-control="car"]'));
  assert.equal(p.app.cpu.input(0, 5), false, 'the broken wire keeps the beam at 0');
});

test('single steps move the machine only when the scan is over', () => {
  const p = page();
  useDoor(p);
  p.editorKey('x'); p.type('Door is open');
  p.editorKey('o'); p.type('Motor up');
  p.click(p.$('#load'));
  p.run(200);
  p.click(p.$('#holdButton'));
  const { y } = p.app.plant.state;
  p.run(500);
  assert.equal(p.app.plant.state.y, y, 'held');
  p.click(p.$('[data-do=stepNetwork]'));
  assert.equal(p.app.plant.state.y, y);
  p.click(p.$('[data-do=stepScan]'));
  assert.ok(p.app.plant.state.y > y);
});

test('every machine can be drawn and painted', () => {
  const p = page();
  for (const o of [...p.$('#machineSelect').options].map((x) => x.value)) {
    p.change(p.$('#machineSelect'), o);
    p.run(300);
    assert.equal(Boolean(p.$('#machine svg')), Boolean(o));
    assert.ok(!/NaN|undefined/.test(p.$('#machine').innerHTML), o);
  }
});

test('the watch table shows, changes and forces values', () => {
  const p = page();
  p.run(100);
  p.click(p.$('[data-tab=watch]'));
  p.click(p.$('[data-watch-do=fill]'));
  const row = (name) => [...p.document.querySelectorAll('[data-watch]')].find((r) => r.querySelector('input').value === name);
  assert.equal(row('Motor').querySelector('.live').textContent, 'FALSE');
  p.change(row('Motor').querySelector('[data-watch-set=value]'), '1');
  p.click(row('Motor').querySelector('[data-watch-do=force]'));
  p.run(100);
  assert.equal(p.app.cpu.output(0, 0), true);
  assert.equal(p.$('#forceNote').hidden, false);
  assert.match(p.$('#forceList').textContent, /%Q0\.0 Motor TRUE/);
  assert.ok(row('Motor').classList.contains('forced'));
  p.click(p.$('[data-unforce=all]'));
  p.run(100);
  assert.equal(p.app.cpu.output(0, 0), false);
  assert.equal(p.$('#forceNote').hidden, true);
  p.click(p.$('[data-watch-do=add]'));
  p.change(p.$('[data-watch]:last-child input'), '%mw40');
  const last = p.$('[data-watch]:last-child');
  assert.equal(last.querySelector('input').value, '%MW40');
  const value = last.querySelector('[data-watch-set=value]');
  value.value = '16#2A';
  p.key(value, 'Enter');
  assert.equal(last.querySelector('.live').textContent, '42');
  p.change(last.querySelector('[data-watch-set=show]'), 'bin');
  assert.equal(last.querySelector('.live').textContent, '2#0000_0000_0010_1010');
  p.app.undo('undo');
  assert.deepEqual(p.errors, []);
});

test('the trace records signals and measures between two marks', () => {
  const p = page();
  p.run(100);
  p.click(p.$('[data-tab=trace]'));
  p.click(p.$('[data-trace-do=fill]'));
  const count = p.document.querySelectorAll('.chip').length;
  assert.equal(count, p.app.ioNames().length);
  p.change(p.$('[data-trace=trigger]'), 'Motor');
  p.change(p.$('[data-trace=seconds]'), '1');
  p.click(p.$('[data-trace-do=record]'));
  p.run(500);
  assert.match(p.$('#traceState').textContent, /Waiting/);
  p.pointer(p.$('[data-press="0.0"]'), 'pointerdown');
  p.run(1000);
  assert.equal(p.$('[data-trace-do=record]').textContent, 'Record');
  assert.equal(p.document.querySelectorAll('.chart .line').length, count);
  assert.ok(p.$('.chart .trigger'));
  const { times } = p.app.tracer.data();
  const { trace } = p.app.dock.views;
  trace.setMark(times[10]);
  trace.setMark(times[60]);
  assert.match(p.$('#traceState').textContent, /A to B: 500 ms, 50 scans/);
  p.click(p.$('[data-trace-do=in]'));
  p.click(p.$('[data-trace-do=left]'));
  p.click(p.$('[data-trace-do=all]'));
  p.key(p.$('#chart'), 'ArrowLeft');
  p.key(p.$('#chart'), 'Escape');
  assert.deepEqual(p.errors, []);
});

test('a running record ends when a new program no longer has its signals', () => {
  const p = page();
  example(p, 'star-delta');
  p.app.change((q) => { q.trace.signals = ['Star time.ET']; q.trace.trigger = ''; });
  p.app.startTrace();
  p.run(100);
  assert.equal(p.app.tracer.running, true);
  const { count } = p.app.tracer;
  p.app.change((q) => { q.blocks[0].networks.splice(1, 2); });
  p.app.loadAndRun();
  p.run(100);
  assert.equal(p.app.tracer.running, false);
  assert.equal(p.app.tracer.count, count);
  assert.deepEqual(p.errors, []);
});

test('a duplicated network gets a new name for each of its timers', () => {
  const p = page();
  const project = JSON.parse(JSON.stringify(p.app.project));
  project.blocks[0].networks = [network([['NO', 'Start'], ['TON', { instance: 'Timer_1', PT: 'T#1s' }], ['TON', { instance: 'Timer_2', PT: 'T#1s' }], ['COIL', 'Motor']])];
  p.app.open(project);
  p.click(p.$('[data-net=copy]'));
  const names = p.app.project.blocks[0].networks.flatMap((n) => n.rung.items).map((i) => i.instance).filter(Boolean);
  assert.equal(names.join(' '), 'Timer_1 Timer_2 Timer_3 Timer_4');
});

// ---- exercises

const openExercise = (p, id) => { p.click(p.$('[data-tab=exercises]')); p.click(p.$(`[data-exercise="${id}"]`)); };
const checkNow = (p) => p.click(p.$('[data-exercise-do=check]'));

test('an exercise opens with its tags and wiring, and a check says what is missing', () => {
  const p = page();
  openExercise(p, 'start-stop');
  assert.equal(p.app.project.exercise, 'start-stop');
  assert.equal(p.app.project.tags.length, 4);
  assert.equal(p.app.cpu.input(0, 1), true, 'the break contact gives 1 at rest');
  assert.match(p.$('.dock .panel').textContent, /Stop switches it off/);
  checkNow(p);
  assert.match(p.$('.result').textContent, /error|Motor should be on/);
});

test('hints come one by one, the solution passes but is not counted as solved', () => {
  const p = page();
  openExercise(p, 'stairs');
  assert.equal(p.document.querySelectorAll('.clue').length, 0);
  p.click(p.$('[data-exercise-do=hint]'));
  p.click(p.$('[data-exercise-do=hint]'));
  assert.equal(p.document.querySelectorAll('.clue').length, 2);
  p.click(p.$('[data-exercise-do=solution]'));
  checkNow(p);
  assert.match(p.$('.result').textContent, /All 4 checks passed/);
  p.click(p.$('[data-exercise-do=list]'));
  assert.doesNotMatch(p.$('[data-exercise="stairs"]').textContent, /solved/i);
  assert.deepEqual(p.errors, []);
});

test('a failed check goes to the trace, an own solution is ticked, and work is kept', () => {
  const p = page();
  openExercise(p, 'stairs');
  const networks = (...rungs) => p.app.change((project) => {
    project.blocks[0].networks = p.window.JSON.parse(JSON.stringify(rungs.map((rung, i) => network(rung, `N${i}`))));
  });
  const lower = [['NO', 'Switch bottom'], ['NC', 'Switch top']];
  networks([or(lower, [['NO', 'Switch top']]), ['COIL', 'Light']]);
  checkNow(p);
  assert.match(p.$('.result').textContent, /1 of 4 checks failed/);
  assert.match(p.$('.result').textContent, /Light should be off after the second switch/);
  p.click(p.$('[data-exercise-do=trace]'));
  assert.equal(p.app.dock.tab, 'trace');
  assert.match(p.$('#traceState').textContent, /On at the bottom, off at the top/);
  assert.equal(p.document.querySelectorAll('.chart .name').length, 3);
  assert.equal(p.document.querySelectorAll('.chart .mark').length, 1, 'the failure is marked');

  p.click(p.$('[data-tab=exercises]'));
  networks([or([['NC', 'Switch bottom'], ['NO', 'Switch top']], lower), ['COIL', 'Light']]);
  assert.match(p.$('.result').textContent, /changed since/);
  checkNow(p);
  assert.match(p.$('.result').textContent, /All 4 checks passed/);
  p.click(p.$('[data-exercise-do=list]'));
  assert.match(p.$('[data-exercise="stairs"]').textContent, /solved/i);
  openExercise(p, 'count');
  p.click(p.$('[data-exercise-do=list]'));
  openExercise(p, 'stairs');
  assert.equal(p.app.project.blocks[0].networks.length, 1);
  assert.equal(p.app.project.blocks[0].networks[0].rung.items.length, 2, 'the work is still there');
  p.click(p.$('[data-exercise-do=over]'));
  assert.equal(p.app.project.blocks[0].networks[0].rung.items.length, 0);
  assert.deepEqual(p.errors, []);
});

test('the guide opens, shows an instruction with its picture, and opens it as a project', () => {
  const p = page();
  assert.equal(p.$('#guide').open, false);
  p.click(p.$('#help'));
  assert.equal(p.$('#guide').open, true);
  assert.match(p.$('#guide h1').textContent, /First steps/);
  p.click(p.$('#guide nav [data-page="i-TON"]'));
  assert.match(p.$('#guide h1').textContent, /On-delay timer/);
  assert.ok(p.$('#guide .demo .rung'));
  assert.ok(p.$('#guide .demo .chart svg'));
  p.click(p.$('#guide [data-try]'));
  assert.equal(p.$('#guide').open, false);
  assert.equal(p.$('#projectName').value, 'TON timer');
  p.run(100);
  assert.equal(p.$('#stateText').textContent, 'RUN');
  assert.deepEqual(p.errors, []);
});

test('every page of the guide draws, and each link in it leads somewhere', () => {
  const p = page();
  p.click(p.$('#help'));
  const pages = [...p.document.querySelectorAll('#guide nav [data-page]')].map((b) => b.dataset.page);
  assert.ok(pages.length > 40);
  assert.equal(new Set(pages).size, pages.length);
  for (const id of pages) {
    p.app.guide.show(id);
    assert.ok(p.$('#guide h1').textContent, id);
    for (const link of p.document.querySelectorAll('#guide article [data-page]')) assert.ok(pages.includes(link.dataset.page), `${id} leads to ${link.dataset.page}`);
    assert.ok(!/undefined|NaN|\$\{/.test(p.$('#guide article').innerHTML), id);
  }
  assert.deepEqual(p.errors, []);
});

test('moving the time in a guide picture shows the network of that moment', () => {
  const p = page();
  p.click(p.$('#help'));
  p.app.guide.show('i-NO');
  const slider = p.$('#guide .demo input[type=range]');
  const at = (n) => { slider.value = n; slider.dispatchEvent(new p.window.Event('input', { bubbles: true })); };
  const coil = p.$('#guide .demo .element.coil');
  at(10);
  assert.ok(!coil.classList.contains('on'));
  at(200);
  assert.ok(coil.classList.contains('on'));
});

test('F1 opens the guide at the selected element, and typing in the guide does not change the program', () => {
  const p = page();
  const before = JSON.stringify(p.app.project);
  const item = p.document.querySelector('#editor .element.coil').dataset.item;
  const { network: net } = [...p.document.querySelectorAll('#editor .network')][0].dataset;
  p.app.goTo({ block: p.app.block.id, network: net, item });
  p.key(p.$('#editor'), 'F1');
  assert.match(p.$('#guide h1').textContent, /Output coil/);
  p.key(p.$('#guide'), 'z', { ctrlKey: true });
  assert.equal(JSON.stringify(p.app.project), before);
});

test('the page says which version it is', () => {
  const p = page();
  p.click(p.$('#help'));
  p.app.guide.show('about');
  assert.match(p.$('#guide article').textContent, new RegExp(JSON.parse(readFileSync('package.json', 'utf8')).version.replaceAll('.', '\\.')));
});

test('the first steps of the guide work as they are written', () => {
  const p = page();
  p.click(p.$('#new'));
  p.editorKey('c'); p.type('Switch');
  p.editorKey('t'); p.type('3s');
  p.editorKey('o'); p.type('Lamp');
  p.click(p.$('#load'));
  assert.equal(p.$('#stateText').textContent, 'RUN');
  assert.equal(p.app.project.tags.map((t) => `${t.name} ${t.address}`).join(), 'Switch %I0.0,Lamp %Q0.0');
  p.app.setInput('0.0', true);
  p.run(2900);
  assert.equal(p.app.cpu.output(0, 0), false);
  p.run(200);
  assert.equal(p.app.cpu.output(0, 0), true);
  assert.deepEqual(p.errors, []);
});

test('the element tab leads to the page of the instruction', () => {
  const p = page();
  const item = p.$('#editor .element.coil').dataset.item;
  p.app.goTo({ block: p.app.block.id, network: p.$('#editor .network').dataset.network, item });
  p.click(p.$('#panel [data-guide]'));
  assert.match(p.$('#guide h1').textContent, /Output coil/);
});

test('on a phone the lower area and the long description are folded at first', () => {
  const p = page(null, 390);
  assert.ok(p.$('#dock').classList.contains('closed'));
  assert.equal(p.$('#editor .about').open, false);
  p.click(p.$('[data-tab=exercises]'));
  assert.ok(!p.$('#dock').classList.contains('closed'));
  const wide = page();
  assert.ok(!wide.$('#dock').classList.contains('closed'));
  assert.equal(wide.$('#editor .about').open, true);
});
