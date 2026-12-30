// The controller: memory, operating states and the scan cycle.
//
// One scan is: read the input terminals into the process image, work through
// OB1 network by network, copy the process image of the outputs to the
// terminals. The clock then moves on by the cycle time.

import { EXECUTE } from './execute.js';
import { Memory } from './memory.js';
import { AREAS, TERMINAL, addressText, parseAddress, resolveOperand } from './operand.js';
import { newCounter, newTimer, updateTimer } from './timers.js';
import { convert } from './types.js';

export const ANALOG_MAX = 27648;
const CLOCK_PERIODS = [100, 200, 400, 500, 800, 1000, 1600, 2000];

export class Cpu {
  constructor() {
    this.state = 'STOP';
    this.program = null;
    this.time = 0;
    this.scanCount = 0;
    this.areas = { I: new Memory(AREAS.I.size), Q: new Memory(AREAS.Q.size), M: new Memory(AREAS.M.size) };
    this.terminals = { I: new Memory(AREAS.I.size), Q: new Memory(AREAS.Q.size) };
    this.instances = {};
    this.forces = new Map();
    this.flow = new Map();
    this.position = null;
    this.work = null;
  }

  // Terminals, as seen from outside.
  setInput(byte, bit, on) { this.terminals.I.write('Bool', byte, bit, on); }
  input(byte, bit) { return this.terminals.I.read('Bool', byte, bit); }
  output(byte, bit) { return this.terminals.Q.read('Bool', byte, bit); }
  setAnalog(channel, value) { this.terminals.I.write('Int', 64 + channel * 2, 0, Math.max(0, Math.min(ANALOG_MAX, Math.round(value)))); }
  analogIn(channel) { return this.terminals.I.read('Int', 64 + channel * 2, 0); }
  analogOut() { return this.terminals.Q.read('Int', 80, 0); }

  download(program) {
    if (this.state !== 'STOP') throw new Error('The program can only be loaded in STOP.');
    this.program = program;
    this.flow = new Map();
    const old = this.instances;
    this.instances = {};
    for (const [name, kind] of Object.entries(program.instances)) {
      this.instances[name] = old[name]?.kind === kind ? old[name] : kind === 'timer' ? newTimer() : newCounter();
    }
  }

  // Warm restart: everything that is not retentive starts from zero.
  run() {
    if (!this.program || this.state !== 'STOP') return false;
    this.areas.I.clear();
    this.areas.Q.clear();
    this.areas.M.clear(this.program.retainBytes);
    for (const [name, kind] of Object.entries(this.program.instances)) this.instances[name] = kind === 'timer' ? newTimer() : newCounter();
    this.scanCount = 0;
    this.flow = new Map();
    this.state = 'STARTUP';
    this.systemBytes();
    const startup = this.program.blocks.OB100;
    if (startup) for (const _ of this.runBlock(startup)) { /* the startup block runs through */ }
    this.state = 'RUN';
    this.position = null;
    this.work = null;
    return true;
  }

  stop() {
    this.state = 'STOP';
    this.work = null;
    this.position = null;
    this.terminals.Q.clear();
  }

  memoryReset() {
    this.stop();
    for (const area of Object.values(this.areas)) area.clear();
    for (const [name, i] of Object.entries(this.instances)) this.instances[name] = i.kind === 'timer' ? newTimer() : newCounter();
    this.flow = new Map();
  }

  // Runs to the end of the scan, whether it starts one or finishes one.
  scan() {
    if (this.state !== 'RUN') return false;
    this.finishScan();
    return true;
  }

  finishScan() {
    if (this.state !== 'RUN') return;
    this.work ??= this.cycle();
    while (!this.work.next().done) { /* next network */ }
    this.work = null;
    this.position = null;
  }

  // Runs one network and says which one it was. Returns null once the
  // outputs have been written and the scan is over.
  stepNetwork() {
    if (this.state !== 'RUN') return null;
    this.work ??= this.cycle();
    const { value, done } = this.work.next();
    this.position = done ? null : value;
    if (done) this.work = null;
    return this.position;
  }

  * cycle() {
    this.areas.I.copyFrom(this.terminals.I);
    this.applyForces('I', this.areas.I);
    this.systemBytes();
    this.flow = new Map();
    yield* this.runBlock(this.program.blocks.OB1);
    this.terminals.Q.copyFrom(this.areas.Q);
    this.applyForces('Q', this.terminals.Q);
    this.time += this.program.cycleMs;
    this.scanCount++;
  }

  systemBytes() {
    if (!this.program.clock) return;
    let clock = 0;
    CLOCK_PERIODS.forEach((period, bit) => { if (this.time % period < period / 2) clock |= 1 << bit; });
    this.areas.M.write('Byte', 0, 0, clock);
    this.areas.M.write('Byte', 1, 0, this.scanCount === 0 ? 0b101 : 0b100);
  }

  * runBlock(block) {
    for (const network of block.networks) {
      yield* this.runSeries(network.rung, true);
      yield { block: block.label, network: network.id, number: network.number };
    }
  }

  * runSeries(series, power) {
    this.flow.set(series.id, power);
    for (const node of series.nodes) {
      const before = power;
      if (node.branches) {
        let joined = false;
        for (const branch of node.branches) joined = (yield* this.runSeries(branch, before)) || joined;
        power = joined;
      } else if (node.type === 'CALL') {
        if (power) yield* this.runBlock(this.program.blocks[node.fc]);
      } else power = EXECUTE[node.type](this, node, power);
      this.flow.set(node.id, { in: before, out: power });
    }
    return power;
  }

  // Forcing replaces what is read from an input terminal and what is written
  // to an output terminal. The program keeps working with its own results.
  force(text, value) {
    const tag = this.program?.tags?.find((t) => t.name.toLowerCase() === text.trim().toLowerCase());
    const at = parseAddress(tag?.address ?? text);
    const address = at && addressText(at);
    if (!at || !TERMINAL.test(address)) return { error: `Only the terminals of the controller can be forced: %I0.0 to %I1.5, %Q0.0 to %Q1.1, %IW64, %IW66 and %QW80. ${text} is none of them.` };
    this.forces.set(address, { ...at, type: at.size === 'X' ? 'Bool' : 'Int', value });
    return { address };
  }

  unforce(address) { this.forces.delete(address); }
  unforceAll() { this.forces.clear(); }

  applyForces(area, memory) {
    for (const f of this.forces.values()) if (f.area === area) memory.write(f.type, f.byte, f.bit, f.value);
  }

  // Access for the instructions.
  instance(name) { return this.instances[name]; }

  read(ref) {
    if (ref.kind === 'constant') return ref.value;
    if (ref.kind === 'member') {
      const i = this.instances[ref.instance];
      if (i.kind === 'timer' && (ref.member === 'Q' || ref.member === 'ET')) updateTimer(i, this.time);
      return convert(i[ref.member], ref.type, ref.want);
    }
    return convert(this.areas[ref.area].read(ref.type, ref.byte, ref.bit), ref.type, ref.want);
  }

  write(ref, value) {
    this.areas[ref.area].write(ref.type, ref.byte, ref.bit, convert(value, ref.want, ref.type));
  }

  readOr(ref, other) { return ref ? this.read(ref) : other; }
  writeIf(ref, value) { if (ref) this.write(ref, value); }

  // Reading and writing from outside, for displays and tests. Reading a timer
  // this way works on a copy, so watching never changes what the program does.
  peekRef(ref) {
    if (ref.kind === 'constant') return ref.value;
    if (ref.kind === 'member') {
      const i = { ...this.instances[ref.instance] };
      if (i.kind === 'timer' && this.state === 'RUN') updateTimer(i, this.time);
      return i[ref.member];
    }
    return this.areas[ref.area].read(ref.type, ref.byte, ref.bit);
  }

  peek(text, type = 'Bool') {
    const ref = resolveOperand(text, { tags: this.program?.tags, instances: this.program?.instances }, type);
    if (ref.error) throw new Error(ref.error);
    return this.peekRef(ref);
  }

  poke(text, type, value) {
    const ref = resolveOperand(text, { tags: this.program?.tags, instances: {} }, type, 'out');
    if (ref.error) throw new Error(ref.error);
    this.write(ref, value);
  }

  pokeRef(ref, value) { this.areas[ref.area].write(ref.type, ref.byte, ref.bit, value); }
}
