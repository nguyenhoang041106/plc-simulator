// Records signals once per scan, like a logic analyser. Without a trigger the
// latest stretch is kept until stop(). With one, a fifth of the time lies
// before the trigger and the record ends by itself.

import { findOperand } from './watch.js';

const MOST = 30000;
const BEFORE = 0.2;

export class Trace {
  static start({ signals, trigger, edge, seconds }, project, cpu) {
    if (!cpu.program) return { error: 'Load the program first.' };
    const names = signals.map((s) => s.trim()).filter(Boolean);
    if (!names.length) return { error: 'Choose at least one signal first.' };
    const refs = [];
    for (const name of names) {
      const { ref, error } = findOperand(name, project, cpu);
      if (error) return { error };
      refs.push(ref);
    }
    let on = null;
    if (trigger.trim()) {
      const { ref, error } = findOperand(trigger, project, cpu);
      if (error) return { error };
      if (ref.type !== 'Bool') return { error: `The trigger must be a Bool, and ${trigger} is ${ref.type}.` };
      on = ref;
    }
    const size = Math.max(10, Math.min(MOST, Math.round((seconds * 1000) / cpu.program.cycleMs)));
    return { trace: new Trace(names, refs, on, edge, size, cpu.program.cycleMs) };
  }

  constructor(names, refs, trigger, edge, size, cycleMs) {
    this.cycleMs = cycleMs;
    this.names = names;
    this.refs = refs;
    this.trigger = trigger;
    this.edge = edge;
    this.size = size;
    this.columns = Array.from({ length: names.length + 1 }, () => new Float64Array(size));
    this.count = 0; // samples taken so far, also those that were pushed out
    this.at = null; // sample number of the trigger
    this.state = trigger ? 'waiting' : 'recording';
    this.last = null;
  }

  get running() { return this.state === 'waiting' || this.state === 'recording' || this.state === 'triggered'; }
  stop() { if (this.running) this.state = 'done'; }

  sample(cpu) {
    if (!this.running) return;
    const place = this.count % this.size;
    this.columns[0][place] = cpu.time - cpu.program.cycleMs;
    this.refs.forEach((ref, i) => { this.columns[i + 1][place] = Number(cpu.peekRef(ref)); });
    if (this.state === 'waiting') {
      const now = cpu.peekRef(this.trigger);
      if (this.last !== null && now !== this.last && now === (this.edge === 'rising')) { this.at = this.count; this.state = 'triggered'; }
      this.last = now;
    }
    this.count++;
    if (this.state === 'triggered' && this.count - this.at >= this.size - Math.min(this.at, Math.round(this.size * BEFORE))) this.state = 'done';
  }

  data() {
    const length = Math.min(this.count, this.size);
    const first = this.count - length;
    const inOrder = (column) => Array.from({ length }, (_, i) => column[(first + i) % this.size]);
    const [times, ...values] = this.columns.map(inOrder);
    return { signals: this.names.map((name, i) => ({ name, type: this.refs[i].type })), times, values, trigger: this.at === null ? null : this.at - first };
  }
}

export function traceCsv({ signals, times, values }) {
  const quote = (s) => `"${s.replaceAll('"', '""')}"`;
  return [['Time in ms', ...signals.map((s) => quote(s.name))], ...times.map((t, i) => [t, ...values.map((v) => v[i])])].map((r) => `${r.join(',')}\r\n`).join('');
}
