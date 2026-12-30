// Watching and changing values from outside, as the watch table does it.

import { MEMBERS, TERMINAL, addressText, defaultType, parseAddress, resolveOperand } from './operand.js';
import { TYPES, formatValue } from './types.js';

export const SHOWS = { '': 'As its type', dec: 'Decimal', hex: 'Hexadecimal', bin: 'Binary', real: 'Real', time: 'Time' };
const SIZE = { 1: 'X', 8: 'B', 16: 'W', 32: 'D' };
const AS_TYPE = { real: 'Real', time: 'Time' };

// The type an operand has by itself.
function ownType(text, tags, instances) {
  const name = text.trim().replace(/^"([^"]*)"$/, '$1').toLowerCase();
  const tag = tags.find((t) => t.name.toLowerCase() === name);
  if (tag) return tag.type;
  const address = parseAddress(name);
  if (address) return defaultType(address);
  const [instance, member] = name.split('.');
  const kind = Object.keys(instances).find((n) => n.toLowerCase() === instance);
  return (kind && MEMBERS[instances[kind]][member?.toUpperCase()]) || 'Bool';
}

// Finds the place an operand stands for: { ref } or { error }.
export function findOperand(text, project, cpu, show = '') {
  if (!text.trim()) return { error: '' };
  const instances = cpu.program?.instances ?? {};
  let type = ownType(text, project.tags, instances);
  const address = parseAddress(text);
  if (address && TYPES[type].bits === 32 && AS_TYPE[show]) type = AS_TYPE[show];
  const ref = resolveOperand(text, { tags: project.tags, instances }, type);
  if (ref.error) return { error: ref.error };
  if (ref.kind === 'constant') return { error: `${text} is a constant.` };
  return { ref };
}

function format(type, value, show) {
  const { bits } = TYPES[type];
  if (type === 'Bool' || type === 'Real' || !['dec', 'hex', 'bin'].includes(show)) return formatValue(type, value);
  if (show === 'dec') return String(value);
  const raw = bits === 32 ? value >>> 0 : value & (2 ** bits - 1);
  if (show === 'hex') return `16#${raw.toString(16).toUpperCase().padStart(bits / 4, '0')}`;
  return `2#${raw.toString(2).padStart(bits, '0').replace(/(?=(?:.{4})+$)(?!^)/g, '_')}`;
}

// What a row of the table shows now.
export function look(row, project, cpu) {
  let { ref, error } = findOperand(row.operand, project, cpu, row.show);
  if (error !== undefined) return { error };
  const address = ref.kind === 'memory' ? addressText({ ...ref, size: SIZE[TYPES[ref.type].bits] }) : null;
  if (row.show === 'hex' && ref.type === 'DInt' && ref.kind === 'memory') ref = { ...ref, type: 'DWord' };
  return { ref, type: ref.type, text: format(ref.type, cpu.peekRef(ref), row.show), terminal: address && TERMINAL.test(address) ? address : null };
}

export function readValue(text, type) {
  let t = text.trim();
  if (!t) return { error: 'Enter a value first.' };
  if (type === 'Bool' && /^[01]$/.test(t)) t = t === '1' ? 'TRUE' : 'FALSE';
  if (type === 'Time' && !/^(T|TIME)#/i.test(t)) t = `T#${t}`;
  const ref = resolveOperand(t, {}, type);
  if (ref.error || ref.kind !== 'constant') return { error: ref.error?.includes('not defined') || !ref.error ? `${text} is not a value of type ${type}.` : ref.error };
  return { value: ref.value };
}

// Writes a value once. Returns why not, or an empty text.
export function modify(row, project, cpu, text) {
  const { ref, error } = findOperand(row.operand, project, cpu, row.show);
  if (error !== undefined) return error || 'Enter an operand first.';
  if (ref.kind === 'member') return `${row.operand} belongs to a ${cpu.program.instances[ref.instance]} and cannot be changed from here.`;
  if (ref.area === 'I') return 'An input is read again at the start of every scan. Force it instead.';
  const { value, error: wrong } = readValue(text, ref.type);
  if (wrong) return wrong;
  cpu.pokeRef(ref, value);
  return '';
}
