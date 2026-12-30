// Connects a machine to a project: the wiring of its buttons, and a tag for
// every terminal that has none. What the machine before it brought along goes
// away again, unless the program uses it.

import { MACHINES, keyOf } from './machines.js';
import { checkTagName } from './operand.js';
import { allItems } from './program.js';

const wiresOf = (id) => MACHINES.find((m) => m.id === id)?.io ?? [];

export function operandsOf(project) {
  const used = new Set();
  for (const { item } of allItems(project)) for (const a of Object.values(item.args ?? {})) if (a) used.add(a.toLowerCase());
  return used;
}

export function useMachine(project, id) {
  const used = operandsOf(project);
  if (project.machine !== id) {
    const old = wiresOf(project.machine);
    project.tags = project.tags.filter((t) => used.has(t.name.toLowerCase()) || !old.some((i) => i.address === t.address && i.name === t.name && i.comment === t.comment));
    for (const i of old) if (!i.drive) delete project.io[keyOf(i.address)];
  }
  project.machine = id;
  for (const i of wiresOf(id)) {
    const key = keyOf(i.address);
    if (i.wire) project.io[key] = { ...i.wire };
    else if (i.sense) delete project.io[key];
    if (project.tags.some((t) => t.address.toUpperCase() === i.address)) continue;
    let name = i.name;
    for (let n = 2; checkTagName(name, project.tags); n++) name = `${i.name} ${n}`;
    project.tags.push({ name, type: i.type, address: i.address, comment: i.comment });
  }
}
