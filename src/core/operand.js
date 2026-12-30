// What can be written above a contact or on a box pin: an address, a tag name,
// a constant, or a member of a timer or counter such as Delay.Q.

import { TYPES, canConvert, parseConstant, wrap } from './types.js';

export const AREAS = {
  I: { name: 'Inputs', size: 1024 },
  Q: { name: 'Outputs', size: 1024 },
  M: { name: 'Bit memory', size: 8192 },
};
// The connections of the controller itself.
export const TERMINAL = /^%(I0\.\d|I1\.[0-5]|Q0\.\d|Q1\.[01]|IW6[46]|QW80)$/;
export const SIZE_BYTES = { X: 1, B: 1, W: 2, D: 4 };
const SIZE_BITS = { X: 1, B: 8, W: 16, D: 32 };
const SIZE_OF_TYPE = { 1: 'X', 8: 'B', 16: 'W', 32: 'D' };

export const MEMBERS = {
  timer: { IN: 'Bool', PT: 'Time', Q: 'Bool', ET: 'Time' },
  counter: { QU: 'Bool', QD: 'Bool', PV: 'Int', CV: 'Int' },
};

export function parseAddress(text) {
  const m = /^%?([IQM])(?:([BWD])(\d+)|(\d+)\.([0-7]))$/i.exec(text.trim());
  if (!m) return null;
  const area = m[1].toUpperCase();
  const size = m[2] ? m[2].toUpperCase() : 'X';
  const byte = Number(m[3] ?? m[4]);
  if (byte + SIZE_BYTES[size] > AREAS[area].size) return null;
  return { area, size, byte, bit: size === 'X' ? Number(m[5]) : 0 };
}

export const addressText = (a) => (a.size === 'X' ? `%${a.area}${a.byte}.${a.bit}` : `%${a.area}${a.size}${a.byte}`);
export const defaultType = (a) => ({ X: 'Bool', B: 'Byte', W: 'Int', D: 'DInt' })[a.size];
export const fitsSize = (address, type) => SIZE_BITS[address.size] === TYPES[type].bits;

const fail = (error, more) => ({ error, ...more });

function constantFor(constant, text, want) {
  const { type, value } = constant;
  const ok = (v) => ({ kind: 'constant', type: want, value: v });
  if (type === want) return ok(wrap(want, value));
  if (want === 'Bool') return fail(`${text} is not a Bool. Use TRUE or FALSE.`);
  if (want === 'Time') return fail(`A time is written like T#5s, not ${text}.`);
  if (type === 'bits' && want !== 'Real') {
    return value < 2 ** TYPES[want].bits ? ok(wrap(want, value)) : fail(`${text} does not fit into ${want}.`);
  }
  if (type === 'number') {
    if (want === 'Real') return ok(wrap('Real', value));
    const { min, max } = TYPES[want];
    return value >= min && value <= max ? ok(value) : fail(`${want} holds ${min} to ${max}, so ${text} does not fit.`);
  }
  return fail(`${text} is a ${type === 'bits' ? 'bit pattern' : type} and cannot be used as ${want}.`);
}

// want is the type the instruction works with; direction "out" means the
// instruction writes to the operand.
export function resolveOperand(raw, { tags = [], instances = {} }, want, direction = 'in') {
  const text = raw.trim().replace(/^"([^"]*)"$/, '$1');
  if (!text) return fail('Operand missing.');
  const compatible = (type) => (direction === 'out' ? canConvert(want, type) : canConvert(type, want));
  const mismatch = (type) => fail(direction === 'out'
    ? `${text} is ${type} and cannot store a ${want} result.`
    : `${text} is ${type}, but ${want} is needed here.`);

  const constant = parseConstant(text);
  if (constant) return direction === 'out' ? fail(`${text} is a constant and cannot be written.`) : constantFor(constant, text, want);

  const memory = (address, type, tag) => {
    if (direction === 'out' && address.area === 'I') return fail(`${text} is an input. The program can read inputs but not write them.`);
    const ref = { kind: 'memory', area: address.area, byte: address.byte, bit: address.bit, type, want };
    return tag ? { ...ref, tag } : ref;
  };

  const address = parseAddress(text);
  if (address) {
    if (fitsSize(address, want)) return memory(address, want);
    if (want === 'Bool') return fail(`${text} is not a single bit. A Bool is needed here, for example %M10.0.`);
    return fail(`${text} has ${SIZE_BITS[address.size]} ${address.size === 'X' ? 'bit' : 'bits'}, but ${want} has ${TYPES[want].bits}.`);
  }
  if (/^%/.test(text)) return fail(`${text} is not an address of this controller.`);

  const tag = tags.find((t) => t.name.toLowerCase() === text.toLowerCase());
  if (tag) {
    const at = parseAddress(tag.address ?? '');
    if (!at) return fail(`Tag ${tag.name} has no valid address.`);
    return compatible(tag.type) ? memory(at, tag.type, tag.name) : mismatch(tag.type);
  }

  const dot = /^([^.]+)\.([^.]+)$/.exec(text);
  if (dot) {
    const name = Object.keys(instances).find((n) => n.toLowerCase() === dot[1].toLowerCase());
    if (!name) return fail(`${dot[1]} is not defined.`);
    const member = dot[2].toUpperCase();
    const type = MEMBERS[instances[name]][member];
    if (!type) return fail(`${name} is a ${instances[name]} and has no member ${dot[2]}. It has ${Object.keys(MEMBERS[instances[name]]).join(', ')}.`);
    if (direction === 'out') return fail(`${text} belongs to the ${instances[name]} and cannot be written.`);
    return compatible(type) ? { kind: 'member', instance: name, member, type, want } : mismatch(type);
  }
  return checkTagName(text, []) ? fail(`${text} cannot be used here.`) : fail(`${text} is not defined.`, { undefinedTag: text });
}

// Returns what is wrong with a name, or null.
export function checkTagName(name, tags, self = null) {
  const text = name.trim();
  if (!text) return 'A tag needs a name.';
  if (text.length > 60) return 'A name has at most 60 characters.';
  if (/["]/.test(text)) return 'A name cannot contain quotation marks.';
  if (text.includes('.')) return parseAddress(text) ? `${text} is an address, so it cannot be a name.` : 'A name cannot contain a dot.';
  if (/^%/.test(text) || parseAddress(text)) return `${text} is an address, so it cannot be a name.`;
  if (parseConstant(text) || /^(\d|T#|TIME#|16#|2#|8#|[+-])/i.test(text)) return `${text} reads like a constant, so it cannot be a name.`;
  if (tags.some((t) => t !== self && t.name.toLowerCase() === text.toLowerCase())) return `The name ${text} is already used.`;
  return null;
}

// The first bytes of M hold the clock and system bits.
export function nextFreeAddress(area, type, tags) {
  const used = new Set();
  for (const tag of tags) {
    const a = parseAddress(tag.address ?? '');
    if (!a || a.area !== area) continue;
    if (a.size === 'X') used.add(a.byte * 8 + a.bit);
    else for (let i = 0; i < SIZE_BITS[a.size]; i++) used.add(a.byte * 8 + i);
  }
  const size = SIZE_OF_TYPE[TYPES[type].bits];
  const step = size === 'X' ? 1 : size === 'B' ? 8 : 16;
  const need = SIZE_BITS[size];
  for (let bit = area === 'M' ? 16 : 0; bit + need <= AREAS[area].size * 8; bit += step) {
    let free = true;
    for (let i = 0; i < need && free; i++) free = !used.has(bit + i);
    if (free) return addressText({ area, size, byte: bit >> 3, bit: size === 'X' ? bit & 7 : 0 });
  }
  return null;
}
