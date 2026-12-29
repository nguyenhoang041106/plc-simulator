// Data types, constants and how values are written down.

export const TYPES = {
  Bool: { bits: 1 },
  Byte: { bits: 8, min: 0, max: 255 },
  Word: { bits: 16, min: 0, max: 65535 },
  DWord: { bits: 32, min: 0, max: 4294967295 },
  Int: { bits: 16, min: -32768, max: 32767 },
  DInt: { bits: 32, min: -2147483648, max: 2147483647 },
  Real: { bits: 32 },
  Time: { bits: 32, min: -2147483648, max: 2147483647 },
};

// Conversions the controller does by itself because no information is lost.
const AUTOMATIC = {
  Byte: ['Word', 'DWord', 'Int', 'DInt'],
  Word: ['DWord', 'Int', 'DInt'],
  DWord: ['DInt'],
  Int: ['DInt', 'Real', 'Word'],
  DInt: ['DWord', 'Real'],
};

export function wrap(type, value) {
  switch (type) {
    case 'Bool': return Boolean(value);
    case 'Real': return Math.fround(value);
    case 'Byte': return value & 0xff;
    case 'Word': return value & 0xffff;
    case 'DWord': return value >>> 0;
    case 'Int': return (value << 16) >> 16;
    default: return value | 0;
  }
}

export const canConvert = (from, to) => from === to || Boolean(AUTOMATIC[from]?.includes(to));
export const convert = (value, from, to) => (from === to ? value : wrap(to, value));

const UNITS = [['d', 86400000], ['h', 3600000], ['m', 60000], ['s', 1000], ['ms', 1]];

function parseTime(text) {
  const [, sign, body] = /^([+-]?)(.+)$/.exec(text) ?? [];
  if (!body) return null;
  let total = 0;
  let last = -1;
  let rest = body.replaceAll('_', '').toLowerCase();
  while (rest) {
    const part = /^(\d+(?:\.\d+)?)(ms|d|h|m|s)/.exec(rest);
    if (!part) return null;
    const unit = UNITS.findIndex(([name]) => name === part[2]);
    if (unit <= last) return null;
    last = unit;
    total += Number(part[1]) * UNITS[unit][1];
    rest = rest.slice(part[0].length);
  }
  total = Math.round(total) * (sign === '-' ? -1 : 1);
  return total >= TYPES.Time.min && total <= TYPES.Time.max ? total : null;
}

// Returns { type, value } or null. Type "number" and "bits" fit several types.
export function parseConstant(text) {
  const t = text.trim();
  const time = /^(?:T|TIME)#(.*)$/i.exec(t);
  if (time) {
    const value = parseTime(time[1]);
    return value === null ? null : { type: 'Time', value };
  }
  if (/^true$/i.test(t)) return { type: 'Bool', value: true };
  if (/^false$/i.test(t)) return { type: 'Bool', value: false };
  const based = /^(?:16#([0-9a-f_]+)|8#([0-7_]+)|2#([01_]+))$/i.exec(t);
  if (based) {
    const digits = (based[1] ?? based[2] ?? based[3]).replaceAll('_', '');
    const value = parseInt(digits, based[1] !== undefined ? 16 : based[2] !== undefined ? 8 : 2);
    return digits && value <= 0xffffffff ? { type: 'bits', value } : null;
  }
  if (/^[+-]?\d+$/.test(t)) return { type: 'number', value: Number(t) };
  if (/^[+-]?\d+\.\d+(?:e[+-]?\d+)?$/i.test(t)) return { type: 'Real', value: Number(t) };
  return null;
}

export function formatTime(ms) {
  if (!ms) return 'T#0ms';
  let rest = Math.abs(ms);
  let text = ms < 0 ? 'T#-' : 'T#';
  for (const [name, size] of UNITS) {
    const n = Math.floor(rest / size);
    rest -= n * size;
    if (n) text += n + name;
  }
  return text;
}

function formatReal(value) {
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value > 0 ? 'Inf' : '-Inf';
  let digits = 6;
  while (digits < 9 && Math.fround(Number(value.toPrecision(digits))) !== value) digits++;
  const text = String(Number(value.toPrecision(digits)));
  if (text.includes('e')) return text.includes('.') ? text : text.replace('e', '.0e');
  return text.includes('.') ? text : `${text}.0`;
}

export function formatValue(type, value) {
  switch (type) {
    case 'Bool': return value ? 'TRUE' : 'FALSE';
    case 'Time': return formatTime(value);
    case 'Real': return formatReal(value);
    case 'Byte': case 'Word': case 'DWord':
      return `16#${value.toString(16).toUpperCase().padStart(TYPES[type].bits / 4, '0')}`;
    default: return String(value);
  }
}
