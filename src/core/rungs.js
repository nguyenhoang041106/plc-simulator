// Short notation for rungs, used by the example projects and the tests:
//   network([or([['NO', 'Start']], [['NO', 'Motor']]), ['NC', 'Stop'], ['COIL', 'Motor']])

import { makeItem, newNetwork, newSeries } from './program.js';

function element([type, spec = {}]) {
  const item = makeItem(type);
  const given = typeof spec === 'string' ? { operand: spec } : spec;
  for (const [key, value] of Object.entries(given)) {
    if (key in item.args) item.args[key] = value;
    else if (key in item) item[key] = value;
    else throw new Error(`${type} has no ${key}`);
  }
  return item;
}

const series = (list) => newSeries(list.map((e) => (Array.isArray(e) ? element(e) : e)));
const group = (type, branches) => ({ id: `${type}${Math.random().toString(36).slice(2, 10)}`, type, branches: branches.map(series) });

export const or = (...branches) => group('parallel', branches);
export const out = (...branches) => group('fork', branches);

export function network(list, title = '', comment = '') {
  return Object.assign(newNetwork(), { title, comment, rung: series(list) });
}
