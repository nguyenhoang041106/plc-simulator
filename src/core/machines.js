// Machines for the program to control. A machine sees only the output
// terminals and answers through its sensors on the input terminals. It breaks
// if it is driven the wrong way, and says why.
//
// io lists the wiring. An entry with "wire" is operated by a person, one with
// "sense" is a sensor (a Bool, or 0 to 1 for an analog input), and one with
// "drive" is an output that step() reads as q[drive].

import { checkTagName, parseAddress } from './operand.js';

const ANALOG_FULL = 27648;
const STEP = 0.01;
const BUTTON = { mode: 'button', nc: false };
const BREAK = { mode: 'button', nc: true };
const SWITCH = { mode: 'switch', nc: false };
const toward = (now, target, by) => (now < target ? Math.min(target, now + by) : Math.max(target, now - by));

const input = (address, name, comment, more) => ({ address, name, comment, type: 'Bool', ...more });
const output = (address, name, drive, comment) => ({ address, name, comment, type: 'Bool', drive });

const DOOR = {
  id: 'door',
  title: 'Garage door',
  text: 'A motor with two directions, two limit switches and a light beam.',
  facts: ['The door needs 6 seconds for the whole way.', 'Never switch on both directions together: that is a short circuit.', 'Switch the motor off at the end of the way, otherwise it burns out.', 'The beam is interrupted while a car stands in the doorway.'],
  io: [
    input('%I0.0', 'Open button', 'Push button, make contact', { wire: BUTTON }),
    input('%I0.1', 'Close button', 'Push button, make contact', { wire: BUTTON }),
    input('%I0.2', 'Stop button', 'Push button, break contact: 1 at rest', { wire: BREAK }),
    input('%I0.3', 'Door is open', 'Limit switch, 1 when the door is fully open', { sense: (s) => s.y >= 0.999 }),
    input('%I0.4', 'Door is closed', 'Limit switch, 1 when the door is fully closed', { sense: (s) => s.y <= 0.001 }),
    input('%I0.5', 'Beam free', 'Light barrier, 1 while nothing is in the way', { sense: (s) => !s.car }),
    output('%Q0.0', 'Motor up', 'up', 'Contactor for opening'),
    output('%Q0.1', 'Motor down', 'down', 'Contactor for closing'),
    output('%Q0.2', 'Warning light', 'light', 'Lamp above the door'),
  ],
  controls: [{ id: 'car', kind: 'toggle', text: 'Car in the doorway', set: (s, on) => {
    if (on && s.y < 0.6) return 'The door is not open far enough for a car.';
    s.car = on;
    return '';
  } }],
  faults: [
    { id: 'open', text: 'Limit switch for open stays at 0', sensor: 'Door is open', value: false },
    { id: 'beam', text: 'Wire of the light barrier is broken', sensor: 'Beam free', value: false },
    { id: 'jam', text: 'The door is jammed' },
  ],
  start: () => ({ y: 0, car: false, push: 0 }),
  step(s, q, dt, m) {
    if (q.up && q.down) { m.damage('Both contactors were on together. The short circuit blew the fuse.'); return; }
    const way = q.up ? 1 : q.down ? 0 : s.y;
    const before = s.y;
    if (!m.has('jam')) s.y = toward(s.y, way, dt / 6);
    if (q.down && s.car && s.y < 0.45) { m.damage('The door hit the car.'); return; }
    s.push = (q.up || q.down) && s.y === before ? s.push + dt : 0;
    if (s.push > 1) m.damage(m.has('jam') ? 'The motor pushed against the jammed door and burned out.' : `The motor kept pushing against the ${q.up ? 'open' : 'closed'} door and burned out.`);
  },
};

const MIXER = {
  id: 'mixer',
  title: 'Mixing tank',
  text: 'Two liquids are filled in, stirred, heated and drained.',
  facts: ['Each valve fills the tank in 10 seconds, both together in 5.', 'The heater must be covered, so heat only while Level low is 1.', 'Above 95 degrees the tank boils over.', 'Stirring takes about 5 seconds.', 'The temperature sensor gives 0 to 27648 for 0 to 100 degrees.'],
  io: [
    input('%I0.0', 'Start button', 'Push button, make contact', { wire: BUTTON }),
    input('%I0.1', 'Stop button', 'Push button, break contact: 1 at rest', { wire: BREAK }),
    input('%I0.2', 'Level low', 'Probe at 5 percent, 1 when covered', { sense: (s) => s.a + s.b >= 5 }),
    input('%I0.3', 'Level middle', 'Probe at 50 percent, 1 when covered', { sense: (s) => s.a + s.b >= 50 }),
    input('%I0.4', 'Level high', 'Probe at 90 percent, 1 when covered', { sense: (s) => s.a + s.b >= 90 }),
    input('%IW64', 'Temperature', '0 to 27648 for 0 to 100 degrees', { type: 'Int', sense: (s) => s.temperature / 100 }),
    output('%Q0.0', 'Valve A', 'valveA', 'Lets in liquid A'),
    output('%Q0.1', 'Valve B', 'valveB', 'Lets in liquid B'),
    output('%Q0.2', 'Stirrer', 'stirrer', 'Motor of the stirrer'),
    output('%Q0.3', 'Heater', 'heater', 'Heating element at the bottom'),
    output('%Q0.4', 'Drain valve', 'drain', 'Empties the tank'),
    output('%Q0.5', 'Ready lamp', 'lamp', 'Free for a message'),
  ],
  controls: [],
  faults: [
    { id: 'valveA', text: 'Valve A does not open' },
    { id: 'high', text: 'Upper level probe stays at 0', sensor: 'Level high', value: false },
    { id: 'sensor', text: 'Wire of the temperature sensor is broken', sensor: 'Temperature', value: 0 },
  ],
  start: () => ({ a: 0, b: 0, temperature: 20, mixed: 0, dry: 0, batch: null, batches: [] }),
  step(s, q, dt, m) {
    const before = s.a + s.b;
    const inA = q.valveA && !m.has('valveA') ? 10 * dt : 0;
    const inB = q.valveB ? 10 * dt : 0;
    s.a += inA;
    s.b += inB;
    const level = s.a + s.b;
    if (inA + inB > 0) {
      s.temperature = (s.temperature * before + 20 * (inA + inB)) / level;
      s.mixed *= before / level;
    }
    if (level > 100) { m.damage('The tank ran over.'); return; }
    if (level > 0) {
      s.temperature -= (s.temperature - 20) * 0.004 * dt;
      if (q.stirrer) s.mixed = Math.min(1, s.mixed + dt / 5);
    } else { s.temperature = 20; s.mixed = 0; }
    s.dry = q.heater && level < 5 ? s.dry + dt : 0;
    if (s.dry > 1) { m.damage('The heater was on without liquid and burned out.'); return; }
    if (q.heater && level >= 5) s.temperature += (400 / Math.max(level, 20)) * dt;
    if (s.temperature > 95) { m.damage('The liquid boiled over.'); return; }
    if (q.drain && level > 0) {
      s.batch ??= { volume: level, a: s.a / level, temperature: s.temperature, mixed: s.mixed };
      const left = Math.max(0, level - 14 * dt) / level;
      s.a *= left;
      s.b *= left;
      if (left === 0) { s.batches.push(s.batch); s.batch = null; }
    } else if (inA + inB > 0) s.batch = null;
  },
};

const PICKER = {
  id: 'picker',
  title: 'Pick and place',
  text: 'An arm with a suction cup carries parts from a chute to a belt.',
  facts: ['The arm swings to the belt while its output is on, and back by itself.', 'It sinks while Lower arm is on, and rises by itself.', 'Swing only with the arm up.', 'Vacuum needs a moment. Part gripped tells when the part holds.', 'Put a part down only while Belt free is 1.'],
  io: [
    input('%I0.0', 'Start button', 'Push button, make contact', { wire: BUTTON }),
    input('%I0.1', 'Stop button', 'Push button, break contact: 1 at rest', { wire: BREAK }),
    input('%I0.2', 'Arm at chute', 'Limit switch', { sense: (s) => s.x <= 0.001 }),
    input('%I0.3', 'Arm at belt', 'Limit switch', { sense: (s) => s.x >= 0.999 }),
    input('%I0.4', 'Arm is up', 'Limit switch', { sense: (s) => s.z <= 0.001 }),
    input('%I0.5', 'Arm is down', 'Limit switch', { sense: (s) => s.z >= 0.999 }),
    input('%I0.6', 'Part waiting', 'Sensor at the end of the chute', { sense: (s) => s.waiting }),
    input('%I0.7', 'Part gripped', 'Vacuum switch, 1 while a part holds', { sense: (s) => s.held }),
    input('%I1.0', 'Belt free', 'Sensor at the start of the belt, 1 while no part lies there', { sense: (s) => s.belt === 0 }),
    output('%Q0.0', 'Swing to belt', 'swing', 'Valve with spring return'),
    output('%Q0.1', 'Lower arm', 'lower', 'Valve with spring return'),
    output('%Q0.2', 'Vacuum', 'vacuum', 'Vacuum valve'),
    output('%Q0.3', 'Running lamp', 'lamp', 'Free for a message'),
  ],
  controls: [
    { id: 'feed', kind: 'toggle', text: 'Feed parts by itself', on: true, set: (s, on) => { s.feed = on; return ''; } },
    { id: 'part', kind: 'button', text: 'Put in a part', set: (s) => {
      if (s.waiting) return 'There is already a part in the chute.';
      s.waiting = true;
      return '';
    } },
  ],
  faults: [
    { id: 'leak', text: 'The suction cup leaks and grips nothing' },
    { id: 'down', text: 'Limit switch for down stays at 0', sensor: 'Arm is down', value: false },
  ],
  start: () => ({ x: 0, z: 0, suction: 0, held: false, waiting: false, feed: true, next: 1, belt: 0, done: 0 }),
  step(s, q, dt, m) {
    const x = toward(s.x, q.swing ? 1 : 0, dt / 1.2);
    if (x !== s.x && s.z > 0.15) { m.damage('The arm was moved sideways while it was down.'); return; }
    s.x = x;
    s.z = toward(s.z, q.lower ? 1 : 0, dt / 0.6);
    s.suction = q.vacuum && !m.has('leak') ? s.suction + dt : 0;
    if (s.z > 0.9 && s.belt > 0 && s.x > 0.8 && s.held) { m.damage('A part was put on top of another one.'); return; }
    if (!s.held && s.suction > 0.3 && s.z >= 0.999) {
      if (s.x <= 0.001 && s.waiting) { s.held = true; s.waiting = false; s.next = 1.5; }
    }
    if (s.held && s.suction === 0) {
      s.held = false;
      if (s.z >= 0.98 && s.x >= 0.999) { s.belt = 1.5; s.done++; } else if (s.z >= 0.98 && s.x <= 0.001 && !s.waiting) s.waiting = true;
      else { m.damage('The part was dropped.'); return; }
    }
    // The belt takes the part away once the arm has left it.
    if (s.belt > 0 && s.z < 0.5) s.belt = Math.max(0, s.belt - dt);
    if (s.feed && !s.waiting && !(s.held && s.x < 0.5)) {
      s.next -= dt;
      if (s.next <= 0) s.waiting = true;
    }
  },
};

const PUMPS = {
  id: 'pumps',
  title: 'Pump station with two pumps',
  text: 'Water runs into a pit. Two pumps share the work of emptying it.',
  facts: ['One pump manages an inflow of up to about 75 percent, both together manage all of it.', 'The float switches are 1 while they are under water.', 'Without water a pump runs dry and breaks after 2 seconds.', 'Pump 1 OK and Pump 2 OK are 0 after the motor protection has tripped.'],
  io: [
    input('%I0.0', 'Automatic', 'Switch', { wire: SWITCH }),
    input('%I0.1', 'Acknowledge', 'Push button, make contact', { wire: BUTTON }),
    input('%I0.2', 'Level stop', 'Float switch at 15 percent', { sense: (s) => s.level >= 15 }),
    input('%I0.3', 'Level start', 'Float switch at 50 percent', { sense: (s) => s.level >= 50 }),
    input('%I0.4', 'Level both', 'Float switch at 75 percent', { sense: (s) => s.level >= 75 }),
    input('%I0.5', 'Level alarm', 'Float switch at 90 percent', { sense: (s) => s.level >= 90 }),
    input('%I0.6', 'Pump 1 OK', 'Motor protection, 1 while in order', { sense: (_, m) => !m.has('trip1') }),
    input('%I0.7', 'Pump 2 OK', 'Motor protection, 1 while in order', { sense: (_, m) => !m.has('trip2') }),
    output('%Q0.0', 'Pump 1', 'pump1', 'Contactor of pump 1'),
    output('%Q0.1', 'Pump 2', 'pump2', 'Contactor of pump 2'),
    output('%Q0.2', 'Alarm lamp', 'lamp', 'Lamp on the cabinet'),
  ],
  controls: [{ id: 'inflow', kind: 'slider', text: 'Inflow', on: 40, set: (s, value) => { s.inflow = Math.max(0, Math.min(100, Number(value) || 0)); return ''; } }],
  faults: [
    { id: 'trip1', text: 'Motor protection of pump 1 has tripped' },
    { id: 'trip2', text: 'Motor protection of pump 2 has tripped' },
    { id: 'clog2', text: 'Pump 2 runs but moves no water' },
  ],
  start: () => ({ level: 30, inflow: 40, running: [false, false], starts: [0, 0], hours: [0, 0], dry: 0 }),
  step(s, q, dt, m) {
    [q.pump1, q.pump2].forEach((on, i) => {
      const runs = Boolean(on) && !m.has(`trip${i + 1}`);
      if (runs && !s.running[i]) s.starts[i]++;
      s.running[i] = runs;
      if (runs) s.hours[i] += dt;
    });
    s.level += s.inflow * 0.05 * dt;
    s.running.forEach((runs, i) => { if (runs && !m.has(`clog${i + 1}`)) s.level -= 3.8 * dt; });
    s.level = Math.max(0, s.level);
    if (s.level > 100) { m.damage('The pit ran over.'); return; }
    s.dry = s.level < 2 && s.running.some(Boolean) ? s.dry + dt : 0;
    if (s.dry > 2) m.damage('A pump ran dry and broke.');
  },
};

export const MACHINES = [DOOR, MIXER, PICKER, PUMPS];
export const isMachine = (id) => MACHINES.some((m) => m.id === id);
export const keyOf = (address) => address.slice(2);
export const isSensor = (entry) => Boolean(entry.sense);

export class Plant {
  constructor(id) {
    this.def = MACHINES.find((m) => m.id === id);
    this.outputs = this.def.io.filter((i) => i.drive).map((i) => ({ drive: i.drive, ...parseAddress(i.address) }));
    this.senses = this.def.io.filter(isSensor).map((i) => ({ ...i, at: parseAddress(i.address) }));
    this.faults = new Set();
    this.reset();
  }

  // The machine is repaired and stands at its start. Faults that were switched on stay.
  reset() {
    this.state = this.def.start();
    this.broken = '';
    this.q = {};
    this.settings = Object.fromEntries(this.def.controls.map((c) => [c.id, c.on ?? false]));
  }

  has(fault) { return this.faults.has(fault); }
  damage(text) { this.broken ||= text; }
  fail(id, on) { if (on) this.faults.add(id); else this.faults.delete(id); }

  // Returns why it is not possible, or an empty text.
  control(id, value) {
    const c = this.def.controls.find((x) => x.id === id);
    const why = c.set(this.state, value);
    if (!why && c.kind !== 'button') this.settings[id] = value;
    return why;
  }

  // read(byte, bit) gives the state of an output terminal.
  advance(seconds, read) {
    for (const o of this.outputs) this.q[o.drive] = read(o.byte, o.bit);
    const parts = Math.max(1, Math.ceil(seconds / STEP - 1e-9));
    for (let i = 0; i < parts && !this.broken; i++) this.def.step(this.state, this.q, seconds / parts, this);
  }

  sensors() {
    return this.senses.map((i) => {
      const fault = this.def.faults.find((f) => f.sensor === i.name && this.has(f.id));
      const raw = i.sense(this.state, this);
      const value = i.type === 'Bool' ? raw : Math.max(0, Math.min(ANALOG_FULL, Math.round(raw * ANALOG_FULL)));
      return { address: i.address, at: i.at, value: fault ? fault.value : value };
    });
  }

  sense(cpu) {
    for (const { at, value } of this.sensors()) {
      if (at.size === 'X') cpu.setInput(at.byte, at.bit, value);
      else cpu.setAnalog((at.byte - 64) / 2, value);
    }
  }
}

export function moveMachine(cpu, plant, seconds) {
  plant.advance(seconds, (byte, bit) => cpu.output(byte, bit));
  plant.sense(cpu);
}

export function runScan(cpu, plant) {
  cpu.scan();
  if (plant) moveMachine(cpu, plant, cpu.program.cycleMs / 1000);
}

// Connects a machine to the project: wiring of the buttons, and a tag for
// every terminal that has none.
export function useMachine(project, id) {
  project.machine = id;
  const def = MACHINES.find((m) => m.id === id);
  if (!def) return;
  for (const i of def.io) {
    const key = keyOf(i.address);
    if (i.wire) project.io[key] = { ...i.wire };
    else if (i.sense) delete project.io[key];
    if (project.tags.some((t) => t.address.toUpperCase() === i.address)) continue;
    let name = i.name;
    for (let n = 2; checkTagName(name, project.tags); n++) name = `${i.name} ${n}`;
    project.tags.push({ name, type: i.type, address: i.address, comment: i.comment });
  }
}
