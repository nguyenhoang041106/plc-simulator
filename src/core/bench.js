// The test bench behind the exercises. Each check runs the compiled program on
// a fresh controller, with a fresh machine if there is one, operates it like a
// person would and stops at the first thing that is not as it should be.

import { compile } from './compile.js';
import { Cpu } from './cpu.js';
import { Plant, moveMachine } from './machines.js';
import { defaultType, parseAddress } from './operand.js';
import { Trace } from './trace.js';

const SLOWEST = 50; // ms per scan. Slower ones miss short presses.
const FASTEST = 10; // Faster ones are checked at this pace, so that the page does not stand still.
const RECORD = 3000;

class Failed extends Error {}

export class Bench {
  constructor(program, io, machine) {
    this.cpu = new Cpu();
    this.io = new Map(io.map((i) => [i.name, { ...i, at: parseAddress(i.address) }]));
    this.plant = machine ? new Plant(machine) : null;
    this.log = [];
    this.step = program.cycleMs / 1000;
    for (const i of this.io.values()) if (i.wire) this.cpu.setInput(i.at.byte, i.at.bit, i.wire.nc);
    this.plant?.sense(this.cpu);
    this.cpu.download(program);
    this.cpu.run();
    const signals = [...this.io.values()];
    this.trace = new Trace(signals.map((i) => i.name), signals.map(({ at }) => ({ kind: 'memory', ...at, type: defaultType(at) })), null, 'rising', RECORD, program.cycleMs);
    this.scan();
  }

  get time() { return this.cpu.time / 1000; }
  note(text) { this.log.push({ time: this.time, text }); }
  fail(text) { throw new Failed(text); }

  scan() {
    this.cpu.scan();
    if (this.cpu.state !== 'RUN') this.fail('The controller went to STOP.');
    this.trace.sample(this.cpu);
    if (this.plant) {
      moveMachine(this.cpu, this.plant, this.step);
      if (this.plant.broken) this.fail(this.plant.broken);
    }
  }

  // A little more for the trace, so that the moment of the failure is not its edge.
  runOn() {
    for (let n = Math.max(20, Math.round(this.trace.count / 12)); n > 0 && this.cpu.state === 'RUN'; n--) { this.cpu.scan(); this.trace.sample(this.cpu); }
    this.trace.stop();
  }

  wait(seconds) { for (let n = Math.max(1, Math.round(seconds / this.step)); n > 0; n--) this.scan(); }

  // ---- what a person does

  put(name, on) { const { at } = this.io.get(name); this.cpu.setInput(at.byte, at.bit, on); }
  switch(name, on) { this.note(`${name} is ${on ? 'closed' : 'opened'}`); this.put(name, on); this.scan(); }
  hold(...names) {
    this.note(`${names.join(' and ')} pressed`);
    for (const name of names) this.put(name, !this.io.get(name).wire.nc);
    this.scan();
  }
  release(...names) {
    this.note(`${names.join(' and ')} released`);
    for (const name of names) this.put(name, this.io.get(name).wire.nc);
    this.scan();
  }
  press(name, seconds = 0.2) { this.hold(name); this.wait(seconds); this.release(name); }
  cut(name) { this.note(`The wire of ${name} breaks`); this.put(name, false); this.scan(); }
  analog(name, value, text) { this.note(text); this.cpu.setAnalog((this.io.get(name).at.byte - 64) / 2, value); this.scan(); }
  control(id, value, text) {
    this.note(text);
    const why = this.plant.control(id, value);
    if (why) this.fail(why);
    this.plant.sense(this.cpu);
  }
  fault(id, on = true) {
    this.note(`${on ? 'Fault' : 'Fault is over'}: ${this.plant.def.faults.find((f) => f.id === id).text}`);
    this.plant.fail(id, on);
    this.plant.sense(this.cpu);
  }

  // ---- what is expected

  on(name) {
    const { at } = this.io.get(name);
    return at.area === 'Q' ? this.cpu.output(at.byte, at.bit) : this.cpu.input(at.byte, at.bit);
  }
  is(name, value, when) { if (this.on(name) !== value) this.fail(`${name} should be ${value ? 'on' : 'off'} ${when}.`); }
  expect(ok, text) { if (!ok) this.fail(text); }
  stays(name, value, seconds, when) {
    this.is(name, value, when);
    for (let n = Math.round(seconds / this.step); n > 0; n--) { this.scan(); this.is(name, value, when); }
  }
  until(ok, seconds, text) {
    for (let n = Math.round(seconds / this.step); n > 0; n--) { if (ok()) return; this.scan(); }
    if (!ok()) this.fail(text);
  }
  becomes(name, value, seconds, when) { this.until(() => this.on(name) === value, seconds, `${name} should be ${value ? 'on' : 'off'} ${when}.`); }
  // How often it switches on in this time.
  flashes(name, seconds) {
    let count = 0;
    let last = this.on(name);
    for (let n = Math.round(seconds / this.step); n > 0; n--) { this.scan(); const now = this.on(name); if (now && !last) count++; last = now; }
    return count;
  }
}

// { problem } if nothing could be checked, otherwise { passed, checks }.
export function runChecks(exercise, project) {
  const { ok, program, messages } = compile(project);
  if (!ok) {
    const n = messages.filter((m) => m.level === 'error').length;
    return { problem: n === 1 ? 'The program still has an error. See Messages.' : `The program still has ${n} errors. See Messages.` };
  }
  if (program.cycleMs > SLOWEST) return { problem: `The cycle time is ${program.cycleMs} ms. The checks need ${SLOWEST} ms or less, see Scan cycle.` };
  const paced = { ...program, cycleMs: Math.max(FASTEST, program.cycleMs) };
  const checks = exercise.checks.map(({ text, run }) => {
    const bench = new Bench(paced, exercise.io, exercise.machine);
    try {
      run(bench);
      return { text, ok: true };
    } catch (error) {
      if (!(error instanceof Failed)) throw error;
      const { time } = bench;
      bench.runOn();
      return { text, ok: false, why: error.message, time, log: bench.log, trace: bench.trace };
    }
  });
  return { passed: checks.every((c) => c.ok), checks };
}


