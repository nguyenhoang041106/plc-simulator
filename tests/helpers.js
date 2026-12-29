import { compile } from '../src/core/compile.js';
import { Cpu } from '../src/core/cpu.js';
import { newFc, newProject, newStartup } from '../src/core/program.js';
import { network } from '../src/core/rungs.js';

// project({ tags, main: [[...elements], ...], fc: [[...]], startup: [[...]] })
export function project({ tags = {}, main = [], startup = null, fcs = [], ...rest } = {}) {
  const p = Object.assign(newProject('Test'), rest);
  p.tags = Object.entries(tags).map(([name, def]) => {
    const [address, type = 'Bool'] = def.split(' ');
    return { name, address, type, comment: '' };
  });
  p.blocks[0].networks = main.map((r) => network(r));
  if (startup) newStartup(p).networks = startup.map((r) => network(r));
  for (const f of fcs) newFc(p).networks = f.map((r) => network(r));
  return p;
}

export function messages(p, level = 'error') {
  return compile(p).messages.filter((m) => m.level === level).map((m) => m.text);
}

// A controller in RUN with the program loaded, plus short helpers.
export function start(def, { run = true } = {}) {
  const p = def.blocks ? def : project(def);
  const result = compile(p);
  if (!result.ok) throw new Error(result.messages.map((m) => m.text).join('\n'));
  const cpu = new Cpu();
  cpu.download(result.program);
  if (run) cpu.run();
  const at = (a) => { const [byte, bit] = a.split('.').map(Number); return [byte, bit]; };
  return Object.assign(cpu, {
    on: (...list) => list.forEach((a) => cpu.setInput(...at(a), true)),
    off: (...list) => list.forEach((a) => cpu.setInput(...at(a), false)),
    lamp: (a) => cpu.output(...at(a)),
    scans: (n) => { for (let i = 0; i < n; i++) cpu.scan(); },
    get: (text, type = 'Bool') => cpu.peek(text, type),
  });
}
