import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/core/compile.js';
import { MACHINES, Plant, runScan } from '../src/core/machines.js';
import { useMachine } from '../src/core/wiring.js';
import { newProject, readProject } from '../src/core/program.js';
import { parseAddress } from '../src/core/operand.js';
import { network } from '../src/core/rungs.js';
import { start } from './helpers.js';

// Drives a machine by hand: on is the set of outputs that are switched on.
function rig(id) {
  const plant = new Plant(id);
  const on = new Set();
  const address = (name) => plant.def.io.find((i) => i.name === name).address;
  return {
    plant,
    set: (...names) => { on.clear(); for (const n of names) on.add(address(n)); },
    go: (seconds) => plant.advance(seconds, (byte, bit) => on.has(`%Q${byte}.${bit}`)),
    see: (name) => plant.sensors().find((s) => s.address === address(name)).value,
  };
}

for (const m of MACHINES) {
  test(`${m.id}: the wiring is complete and can be used in a project`, () => {
    const p = newProject();
    useMachine(p, m.id);
    assert.equal(p.machine, m.id);
    assert.equal(p.tags.length, m.io.length);
    assert.ok(m.io.every((i) => parseAddress(i.address) && i.name && i.comment), 'address, name and comment');
    assert.equal(new Set(m.io.map((i) => i.address)).size, m.io.length);
    assert.deepEqual(compile(p).messages.filter((x) => x.level === 'error'), []);
    assert.equal(readProject(JSON.stringify(p)).machine, m.id);
    const cpu = start(p);
    const plant = new Plant(m.id);
    for (let i = 0; i < 500; i++) runScan(cpu, plant);
    assert.equal(plant.broken, '', 'nothing breaks while everything is off');
  });
}

test('taking a machine keeps the tags that are there', () => {
  const p = newProject();
  p.tags = [{ name: 'Up', type: 'Bool', address: '%Q0.0', comment: '' }, { name: 'Motor down', type: 'Bool', address: '%M10.0', comment: '' }];
  useMachine(p, 'door');
  assert.equal(p.tags.find((t) => t.address === '%Q0.0').name, 'Up');
  assert.equal(p.tags.find((t) => t.address === '%Q0.1').name, 'Motor down 2');
  const count = p.tags.length;
  useMachine(p, 'door');
  assert.equal(p.tags.length, count);
});

test('an unknown machine in a file is dropped', () => {
  assert.equal(readProject(JSON.stringify({ ...newProject(), machine: 'rocket' })).machine, '');
});

test('a long scan and many short ones move a machine the same way', () => {
  const a = rig('door'); const b = rig('door');
  a.set('Motor up'); b.set('Motor up');
  a.go(2);
  for (let i = 0; i < 200; i++) b.go(0.01);
  assert.ok(Math.abs(a.plant.state.y - b.plant.state.y) < 1e-6);
});

test('door: opens, reports its ends, and pushing on burns the motor', () => {
  const r = rig('door');
  assert.deepEqual([r.see('Door is closed'), r.see('Door is open')], [true, false]);
  r.set('Motor up');
  r.go(1);
  assert.deepEqual([r.see('Door is closed'), r.see('Door is open')], [false, false]);
  while (!r.see('Door is open')) r.go(0.05);
  r.set();
  r.go(5);
  assert.equal(r.plant.broken, '');
  r.set('Motor up');
  r.go(3);
  assert.match(r.plant.broken, /burned out/);
  r.set('Motor down');
  const { y } = r.plant.state;
  r.go(1);
  assert.equal(r.plant.state.y, y, 'a broken machine does not move');
  r.plant.reset();
  assert.equal(r.plant.broken, '');
});

test('door: both contactors at once blow the fuse', () => {
  const r = rig('door');
  r.set('Motor up', 'Motor down');
  r.go(0.01);
  assert.match(r.plant.broken, /short circuit/);
});

test('door: a car interrupts the beam and can be hit', () => {
  const r = rig('door');
  assert.match(r.plant.control('car', true), /not open/);
  r.set('Motor up');
  while (!r.see('Door is open')) r.go(0.05);
  assert.equal(r.plant.control('car', true), '');
  assert.equal(r.see('Beam free'), false);
  r.set('Motor down');
  r.go(1);
  assert.equal(r.plant.broken, '');
  r.go(5);
  assert.match(r.plant.broken, /hit the car/);
});

test('mixer: levels, temperature, and a good batch', () => {
  const r = rig('mixer');
  assert.deepEqual([r.see('Level low'), r.see('Level middle'), r.see('Level high')], [false, false, false]);
  r.set('Valve A');
  while (!r.see('Level middle')) r.go(0.02);
  r.set('Valve B');
  while (!r.see('Level high')) r.go(0.02);
  const cold = r.see('Temperature');
  r.set('Heater', 'Stirrer');
  while (r.plant.state.temperature < 60) r.go(0.02);
  assert.ok(r.see('Temperature') > cold);
  assert.ok(Math.abs(r.see('Temperature') / 27648 - 0.6) < 0.01, '0 to 27648 stands for 0 to 100 degrees');
  r.set('Drain valve');
  while (r.see('Level low')) r.go(0.02);
  r.go(2);
  const [batch] = r.plant.state.batches;
  assert.ok(Math.abs(batch.a - 0.55) < 0.06 && batch.temperature > 55 && batch.mixed > 0.9, JSON.stringify(batch));
  assert.equal(r.plant.broken, '');
});

test('mixer: runs over, heats dry, boils', () => {
  const a = rig('mixer');
  a.set('Valve A', 'Valve B');
  a.go(20);
  assert.match(a.plant.broken, /ran over/);
  const b = rig('mixer');
  b.set('Heater');
  b.go(2);
  assert.match(b.plant.broken, /without liquid/);
  const c = rig('mixer');
  c.set('Valve A');
  c.go(3);
  c.set('Heater');
  c.go(60);
  assert.match(c.plant.broken, /boiled/);
});

test('mixer: faults', () => {
  const r = rig('mixer');
  r.plant.fail('valveA', true);
  r.set('Valve A');
  r.go(5);
  assert.equal(r.plant.state.a, 0);
  r.plant.fail('valveA', false);
  r.go(9.5);
  assert.equal(r.see('Level high'), true);
  r.plant.fail('high', true);
  assert.equal(r.see('Level high'), false);
  r.plant.fail('sensor', true);
  assert.equal(r.see('Temperature'), 0);
});

const until = (r, name, want = true) => { let n = 0; while (r.see(name) !== want) { r.go(0.02); assert.ok(++n < 3000, `${name} never came`); } };

test('picker: carries a part from the chute to the belt', () => {
  const r = rig('picker');
  until(r, 'Part waiting');
  r.set('Lower arm'); until(r, 'Arm is down');
  r.set('Lower arm', 'Vacuum'); until(r, 'Part gripped');
  r.set('Vacuum'); until(r, 'Arm is up');
  r.set('Vacuum', 'Swing to belt'); until(r, 'Arm at belt');
  r.set('Vacuum', 'Swing to belt', 'Lower arm'); until(r, 'Arm is down');
  r.set('Swing to belt', 'Lower arm'); until(r, 'Part gripped', false);
  assert.equal(r.see('Belt free'), false);
  r.set('Swing to belt'); until(r, 'Arm is up');
  r.set(); until(r, 'Arm at chute');
  until(r, 'Belt free');
  assert.equal(r.plant.state.done, 1);
  assert.equal(r.plant.broken, '');
});

test('picker: swinging while down, dropping, and placing on a full belt break something', () => {
  const a = rig('picker');
  a.set('Lower arm'); until(a, 'Arm is down');
  a.set('Lower arm', 'Swing to belt'); a.go(1);
  assert.match(a.plant.broken, /sideways/);

  const b = rig('picker');
  until(b, 'Part waiting');
  b.set('Lower arm'); until(b, 'Arm is down');
  b.set('Lower arm', 'Vacuum'); until(b, 'Part gripped');
  b.set('Vacuum'); until(b, 'Arm is up');
  b.set(); b.go(1);
  assert.match(b.plant.broken, /dropped/);
});

test('picker: with the feeder off a part comes only when it is put in', () => {
  const r = rig('picker');
  r.plant.control('feed', false);
  r.plant.state.waiting = false;
  r.go(10);
  assert.equal(r.see('Part waiting'), false);
  assert.equal(r.plant.control('part', true), '');
  assert.equal(r.see('Part waiting'), true);
  assert.match(r.plant.control('part', true), /already/);
});

test('pumps: the pit fills, the pumps empty it, floats switch in order', () => {
  const r = rig('pumps');
  r.plant.control('inflow', 100);
  const order = ['Level stop', 'Level start', 'Level both', 'Level alarm'];
  for (const name of order) until(r, name);
  r.set('Pump 1', 'Pump 2');
  for (const name of [...order].reverse()) until(r, name, false);
  assert.equal(r.plant.broken, '');
  assert.deepEqual(r.plant.state.starts, [1, 1]);
  r.plant.control('inflow', 0);
  r.go(15);
  assert.match(r.plant.broken, /ran dry/);
});

test('pumps: overflow, a tripped pump and a clogged pump', () => {
  const r = rig('pumps');
  r.plant.control('inflow', 100);
  r.plant.fail('trip1', true);
  assert.equal(r.see('Pump 1 OK'), false);
  assert.equal(r.see('Pump 2 OK'), true);
  r.set('Pump 1');
  r.go(3);
  assert.equal(r.plant.state.running[0], false);
  r.plant.fail('trip1', false);
  r.plant.fail('clog2', true);
  r.set('Pump 2');
  r.go(60);
  assert.match(r.plant.broken, /ran over/);
});

test('a scan runs the program first and then the machine', () => {
  const p = newProject();
  useMachine(p, 'door');
  const cpu = start(p);
  const plant = new Plant('door');
  cpu.force('Motor up', true);
  runScan(cpu, plant);
  assert.ok(plant.state.y > 0);
  assert.equal(cpu.get('Door is closed'), false, 'the first scan did not know the machine yet');
  runScan(cpu, plant);
  assert.equal(cpu.input(0, 5), true, 'the machine drives its sensors');
});

test('a machine keeps going while the controller is in STOP', () => {
  const plant = new Plant('pumps');
  plant.control('inflow', 100);
  const { level } = plant.state;
  plant.advance(1, () => false);
  assert.ok(plant.state.level > level);
});

test('another machine takes away what the first one brought, but nothing the program uses', () => {
  const p = newProject();
  p.tags = [{ name: 'Mine', type: 'Bool', address: '%M20.0', comment: '' }];
  useMachine(p, 'door');
  p.blocks[0].networks = [network([['NO', 'Beam free'], ['COIL', 'Mine']])];
  useMachine(p, 'mixer');
  const names = p.tags.map((t) => t.name);
  assert.ok(names.includes('Mine') && names.includes('Beam free') && names.includes('Valve A'));
  assert.ok(!names.includes('Motor up') && !names.includes('Close button'));
  assert.deepEqual(p.io['0.1'], { mode: 'button', nc: true });
  assert.equal(p.io['0.2'], undefined);
  useMachine(p, '');
  assert.deepEqual(p.tags.map((t) => t.name), ['Mine', 'Beam free']);
  assert.deepEqual(p.io, {});
});
