import test from 'node:test';
import assert from 'node:assert/strict';
import { project, start } from './helpers.js';
import { or, out } from '../src/core/rungs.js';

test('a contact and a coil', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']]] });
  c.scan();
  assert.equal(c.lamp('0.0'), false);
  c.on('0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), true);
  c.off('0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});

test('inputs change for the program only at the start of a scan', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']], [['NO', '%I0.0'], ['COIL', '%Q0.1']]] });
  c.stepNetwork();
  assert.equal(c.get('%Q0.0'), false);
  c.on('0.0');
  c.finishScan();
  assert.equal(c.lamp('0.1'), false, 'the input changed in the middle of the scan');
  c.scan();
  assert.equal(c.lamp('0.0'), true);
  assert.equal(c.lamp('0.1'), true);
});

test('outputs reach the terminals only at the end of a scan', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']], [['NO', '%Q0.0'], ['COIL', '%Q0.1']]] });
  c.on('0.0');
  c.stepNetwork();
  assert.equal(c.get('%Q0.0'), true, 'the process image already has the new state');
  assert.equal(c.lamp('0.0'), false, 'the terminal does not');
  c.stepNetwork();
  c.finishScan();
  assert.equal(c.lamp('0.0'), true);
  assert.equal(c.lamp('0.1'), true);
});

test('networks run from top to bottom, so order decides within one scan', () => {
  const down = start({ main: [[['NO', '%I0.0'], ['COIL', '%M10.0']], [['NO', '%M10.0'], ['COIL', '%Q0.0']]] });
  down.on('0.0');
  down.scan();
  assert.equal(down.lamp('0.0'), true, 'written above, read below: same scan');
  const up = start({ main: [[['NO', '%M10.0'], ['COIL', '%Q0.0']], [['NO', '%I0.0'], ['COIL', '%M10.0']]] });
  up.on('0.0');
  up.scan();
  assert.equal(up.lamp('0.0'), false, 'read above, written below: one scan later');
  up.scan();
  assert.equal(up.lamp('0.0'), true);
});

test('of two coils on one bit the last one wins', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']], [['NO', '%I0.1'], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
  c.off('0.0');
  c.on('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), true);
});

test('seal-in: start latches, stop releases, stop wins', () => {
  const c = start({ main: [[or([['NO', '%I0.0']], [['NO', '%Q0.0']]), ['NC', '%I0.1'], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scan();
  c.off('0.0');
  c.scans(5);
  assert.equal(c.lamp('0.0'), true, 'holds itself');
  c.on('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
  c.off('0.1');
  c.scans(3);
  assert.equal(c.lamp('0.0'), false, 'stays off after stop is released');
  c.on('0.0', '0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), false, 'both pressed');
});

test('set and reset coils hold, and the lower one wins', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['S', '%Q0.0']], [['NO', '%I0.1'], ['R', '%Q0.0']]] });
  c.on('0.0');
  c.scan();
  c.off('0.0');
  c.scans(3);
  assert.equal(c.lamp('0.0'), true);
  c.on('0.0', '0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
});

test('SR lets reset win, RS lets set win', () => {
  const c = start({ main: [
    [['NO', '%I0.0'], ['SR', { operand: '%M10.0', R1: '%I0.1' }], ['COIL', '%Q0.0']],
    [['NO', '%I0.1'], ['RS', { operand: '%M10.1', S1: '%I0.0' }], ['COIL', '%Q0.1']],
  ] });
  c.on('0.0');
  c.scan();
  c.off('0.0');
  c.scan();
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [true, true]);
  c.on('0.0', '0.1');
  c.scan();
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [false, true]);
  c.off('0.0');
  c.scan();
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [false, false]);
});

test('NOT, negated coil and a coil in the middle of a rung', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['COIL', '%M10.0'], ['NOT'], ['COIL', '%Q0.0'], ['NCOIL', '%Q0.1']]] });
  c.scan();
  assert.deepEqual([c.get('%M10.0'), c.lamp('0.0'), c.lamp('0.1')], [false, true, false]);
  c.on('0.0');
  c.scan();
  assert.deepEqual([c.get('%M10.0'), c.lamp('0.0'), c.lamp('0.1')], [true, false, true]);
});

test('output branches all get the power at the split', () => {
  const c = start({ main: [[['NO', '%I0.0'], out([['COIL', '%Q0.0']], [['NO', '%I0.1'], ['COIL', '%Q0.1']], [['NC', '%I0.1'], ['COIL', '%Q0.2']])]] });
  c.on('0.0');
  c.scan();
  assert.deepEqual(['0.0', '0.1', '0.2'].map(c.lamp), [true, false, true]);
  c.on('0.1');
  c.scan();
  assert.deepEqual(['0.0', '0.1', '0.2'].map(c.lamp), [true, true, false]);
});

test('every parallel way is worked through, also when the first already passes power', () => {
  const c = start({ main: [[or([['NO', '%I0.0']], [['NO', '%I0.1'], ['COIL', '%M10.0']]), ['COIL', '%Q0.0']]] });
  c.on('0.0', '0.1');
  c.scan();
  assert.equal(c.get('%M10.0'), true);
});

test('a rising edge lasts one scan', () => {
  const c = start({ main: [[['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.0']]] });
  const seen = [];
  for (const press of [0, 1, 1, 0, 1]) {
    press ? c.on('0.0') : c.off('0.0');
    c.scan();
    seen.push(Number(c.lamp('0.0')));
  }
  assert.deepEqual(seen, [0, 1, 0, 0, 1]);
});

test('a falling edge lasts one scan', () => {
  const c = start({ main: [[['N', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.0']]] });
  const seen = [];
  for (const press of [0, 1, 1, 0, 0]) {
    press ? c.on('0.0') : c.off('0.0');
    c.scan();
    seen.push(Number(c.lamp('0.0')));
  }
  assert.deepEqual(seen, [0, 0, 0, 1, 0]);
});

test('an edge contact without power in front still follows its bit', () => {
  const c = start({ main: [[['NO', '%I0.1'], ['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.0']]] });
  c.on('0.0');
  c.scan();
  c.on('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), false, 'the edge was over before the power came');
});

test('P_TRIG looks at the power of the whole rung', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['NO', '%I0.1'], ['P_TRIG', { edge: '%M10.0' }], ['COIL', '%Q0.0']], [['NO', '%I0.0'], ['N_TRIG', { edge: '%M10.1' }], ['COIL', '%Q0.1']]] });
  c.on('0.0');
  c.scan();
  assert.equal(c.lamp('0.0'), false);
  c.on('0.1');
  c.scan();
  assert.equal(c.lamp('0.0'), true);
  c.scan();
  assert.equal(c.lamp('0.0'), false);
  c.off('0.0');
  c.scan();
  assert.equal(c.lamp('0.1'), true);
  c.scan();
  assert.equal(c.lamp('0.1'), false);
});

test('one memory bit shared by two edges breaks the second one', () => {
  const c = start({ main: [[['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.0']], [['P', { operand: '%I0.0', edge: '%M10.0' }], ['COIL', '%Q0.1']]] });
  c.on('0.0');
  c.scan();
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [true, false]);
});

test('an input that is already 1 at start gives an edge in the first scan', () => {
  const c = start({ main: [[['P', { operand: '%I0.0', edge: '%M10.0' }], ['S', '%Q0.0']]] }, { run: false });
  c.on('0.0');
  c.run();
  c.scan();
  assert.equal(c.lamp('0.0'), true);
});

test('a function runs only while its call has power, and its coils hold otherwise', () => {
  const c = start({ main: [[['NO', '%I0.0'], ['CALL', { fc: 'FC1' }], ['COIL', '%Q0.1']]], fcs: [[[['NO', '%I0.1'], ['COIL', '%Q0.0']]]] });
  c.on('0.0', '0.1');
  c.scan();
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [true, true]);
  c.off('0.0', '0.1');
  c.scans(3);
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [true, false], 'the coil in the skipped function keeps its state');
});

test('stepping goes into a called function network by network', () => {
  const c = start({ main: [[['CALL', { fc: 'FC1' }]], [['NC', '%I0.7'], ['COIL', '%Q0.3']]], fcs: [[[['NC', '%I0.7'], ['COIL', '%Q0.0']], [['NC', '%I0.7'], ['COIL', '%Q0.1']]]] });
  const seen = [];
  for (let i = 0; i < 4; i++) {
    const at = c.stepNetwork();
    seen.push(`${at.block} ${at.number}`);
  }
  assert.deepEqual(seen, ['FC1 1', 'FC1 2', 'OB1 1', 'OB1 2']);
});

test('stepping through a scan ends up where one whole scan ends up', () => {
  const def = { main: [[['NC', '%I0.0'], ['TON', { instance: 'T', PT: 'T#30ms', ET: '%MD20' }], ['COIL', '%Q0.0']], [['NO', '%Q0.0'], ['ADD', { IN1: '%MW30', IN2: '1', OUT: '%MW30' }]]] };
  const a = start(def);
  const b = start(def);
  for (let i = 0; i < 8; i++) {
    a.scan();
    b.stepNetwork();
    b.stepNetwork();
    b.finishScan();
    assert.deepEqual(b.areas.M.bytes, a.areas.M.bytes);
    assert.equal(b.time, a.time);
  }
});

test('the startup block runs once, before the first scan', () => {
  const c = start({ startup: [[['MOVE', { IN: '7', OUT: '%MW10' }], ['ADD', { IN1: '%MW12', IN2: '1', OUT: '%MW12' }]]], main: [[['MOVE', { IN: '%MW10', OUT: '%MW14' }]]] }, { run: false });
  c.run();
  assert.equal(c.get('%MW10', 'Int'), 7);
  assert.equal(c.get('%MW14', 'Int'), 0, 'the main block has not run yet');
  c.scans(3);
  assert.equal(c.get('%MW14', 'Int'), 7);
  assert.equal(c.get('%MW12', 'Int'), 1);
});

test('the startup block sees no inputs yet', () => {
  const c = start({ startup: [[['NO', '%I0.0'], ['S', '%M10.0']], [['NC', '%I0.0'], ['S', '%M10.1']]], main: [[]] }, { run: false });
  c.on('0.0');
  c.run();
  assert.deepEqual([c.get('%M10.0'), c.get('%M10.1')], [false, true]);
});

test('the first scan bit is 1 during startup and the first scan only', () => {
  const c = start({ startup: [[['NO', '%M1.0'], ['S', '%M10.0']]], main: [[['NO', '%M1.0'], ['ADD', { IN1: '%MW12', IN2: '1', OUT: '%MW12' }]], [['NO', '%M1.2'], ['COIL', '%Q0.0']], [['NO', '%M1.3'], ['COIL', '%Q0.1']]] });
  assert.equal(c.get('%M10.0'), true);
  c.scans(4);
  assert.equal(c.get('%MW12', 'Int'), 1);
  assert.deepEqual([c.lamp('0.0'), c.lamp('0.1')], [true, false]);
});

test('the clock byte blinks at its eight rates', () => {
  const c = start({ main: [[]] });
  const periods = [100, 200, 400, 500, 800, 1000, 1600, 2000];
  const changes = periods.map(() => 0);
  let last = 0;
  for (let i = 0; i < 1600; i++) {
    c.scan();
    const now = c.get('%MB0', 'Byte');
    periods.forEach((_, b) => { if (((now ^ last) >> b) & 1) changes[b]++; });
    last = now;
  }
  periods.forEach((p, b) => assert.ok(Math.abs(changes[b] - (16000 / p) * 2) <= 1, `bit ${b}: ${changes[b]}`));
});

test('without clock and system bytes the memory is free', () => {
  const c = start({ clock: false, main: [[['NC', '%I0.0'], ['COIL', '%M1.0']], [['NO', '%M1.2'], ['COIL', '%Q0.0']]] });
  c.scans(3);
  assert.equal(c.get('%MB1', 'Byte'), 1);
  assert.equal(c.get('%MB0', 'Byte'), 0);
});

test('stop switches the outputs off and freezes the program', () => {
  const c = start({ main: [[['NC', '%I0.0'], ['COIL', '%Q0.0']], [['MOVE', { IN: '500', OUT: '%QW80' }]]] });
  c.scan();
  assert.equal(c.lamp('0.0'), true);
  assert.equal(c.analogOut(), 500);
  c.stop();
  assert.equal(c.state, 'STOP');
  assert.equal(c.lamp('0.0'), false);
  assert.equal(c.analogOut(), 0);
  const time = c.time;
  c.scans(3);
  assert.equal(c.time, time);
  assert.equal(c.lamp('0.0'), false);
});

test('a restart clears ordinary memory, keeps the retentive part and breaks the seal-in', () => {
  const c = start({ retainBytes: 20, main: [
    [or([['NO', '%I0.0']], [['NO', '%Q0.0']]), ['COIL', '%Q0.0']],
    [['NO', '%I0.0'], ['S', '%M15.0']],
    [['NO', '%I0.0'], ['S', '%M25.0']],
  ] });
  c.on('0.0');
  c.scan();
  c.off('0.0');
  c.scan();
  c.stop();
  assert.equal(c.get('%M25.0'), true, 'still readable in STOP');
  c.run();
  c.scan();
  assert.equal(c.lamp('0.0'), false, 'the motor does not restart by itself');
  assert.equal(c.get('%M15.0'), true);
  assert.equal(c.get('%M25.0'), false);
});

test('a memory reset clears everything and leaves the controller in STOP', () => {
  const c = start({ retainBytes: 100, main: [[['NC', '%I0.0'], ['S', '%M15.0']]] });
  c.scan();
  c.memoryReset();
  assert.equal(c.state, 'STOP');
  assert.equal(c.get('%M15.0'), false);
  assert.ok(c.program, 'the program stays loaded');
});

test('without a program there is no RUN', async () => {
  const { Cpu } = await import('../src/core/cpu.js');
  const c = new Cpu();
  assert.equal(c.run(), false);
  assert.equal(c.state, 'STOP');
});

test('the loaded program does not change while the project is edited', async () => {
  const { compile } = await import('../src/core/compile.js');
  const { Cpu } = await import('../src/core/cpu.js');
  const p = project({ main: [[['NO', '%I0.0'], ['COIL', '%Q0.0']]] });
  const c = new Cpu();
  c.download(compile(p).program);
  c.run();
  p.blocks[0].networks[0].rung.items[0].args.operand = '%I0.1';
  p.blocks[0].networks[0].rung.items.pop();
  c.setInput(0, 0, true);
  c.scan();
  assert.equal(c.output(0, 0), true);
});

test('downloading keeps memory until the restart, and loads in STOP only', () => {
  const c = start({ main: [[['NC', '%I0.0'], ['S', '%M25.0']]] });
  c.scan();
  const { program } = c;
  assert.throws(() => c.download(program), /STOP/);
  c.stop();
  c.download(program);
  assert.equal(c.get('%M25.0'), true);
});

test('the flow record tells which elements and branches had power', () => {
  const p = project({ main: [[or([['NO', '%I0.0']], [['NC', '%I0.0']]), ['NO', '%I0.1'], ['COIL', '%Q0.0']]] });
  const c = start(p);
  c.on('0.0');
  c.scan();
  const [par, no, coil] = p.blocks[0].networks[0].rung.items;
  assert.deepEqual(c.flow.get(par.id), { in: true, out: true });
  assert.deepEqual(c.flow.get(par.branches[0].items[0].id), { in: true, out: true });
  assert.deepEqual(c.flow.get(par.branches[1].items[0].id), { in: true, out: false });
  assert.deepEqual(c.flow.get(no.id), { in: true, out: false });
  assert.deepEqual(c.flow.get(coil.id), { in: false, out: false });
  assert.equal(c.flow.get(par.branches[1].id), true);
});

test('a function that is not called has no flow record', () => {
  const p = project({ main: [[['NO', '%I0.0'], ['CALL', { fc: 'FC1' }]]], fcs: [[[['NC', '%I0.1'], ['COIL', '%Q0.0']]]] });
  const c = start(p);
  c.on('0.0');
  c.scan();
  const nc = p.blocks[1].networks[0].rung.items[0];
  assert.equal(c.flow.get(nc.id).out, true);
  c.off('0.0');
  c.scan();
  assert.equal(c.flow.get(nc.id), undefined);
});

test('analog inputs arrive as words and stay within the converter range', () => {
  const c = start({ main: [[['MOVE', { IN: '%IW64', OUT: '%MW10' }], ['MOVE', { IN: '%IW66', OUT: '%MW12' }]]] });
  c.setAnalog(0, 13824);
  c.setAnalog(1, 99999);
  c.scan();
  assert.equal(c.get('%MW10', 'Int'), 13824);
  assert.equal(c.get('%MW12', 'Int'), 27648);
});

test('the cycle time sets how far the clock moves', () => {
  const c = start({ cycleMs: 25, main: [[]] });
  c.scans(4);
  assert.equal(c.time, 100);
});
