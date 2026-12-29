// The instruction list on the left.

import { GROUPS, INSTRUCTIONS } from '../core/instructions.js';
import { esc } from './ladder.js';

export function tileIcon(type) {
  const { shape, glyph, label } = INSTRUCTIONS[type];
  const wide = (glyph ?? '').length > 1;
  const text = (t) => `<text x="23" y="17" text-anchor="middle"${t.length > 5 ? ' textLength="34" lengthAdjust="spacingAndGlyphs"' : ''}>${t}</text>`;
  const body = {
    contact: () => (wide ? `<path class="ink" d="M2 13h7M37 13h7M9 4v18M37 4v18"/>${text(glyph)}` : `<path class="ink" d="M2 13h13M31 13h13M15 4v18M31 4v18${glyph === '/' ? 'M17 20L29 6' : ''}"/>${glyph && glyph !== '/' ? text(glyph) : ''}`),
    coil: () => `<path class="ink" d="M2 13h11M33 13h11M17 4Q9 13 17 22M29 4Q37 13 29 22${glyph === '/' ? 'M18 19L28 7' : ''}"/>${glyph && glyph !== '/' ? text(glyph) : ''}`,
    compare: () => `<path class="ink" d="M2 13h7M37 13h7M9 3v20M37 3v20"/>${text('&gt;=')}`,
    box: () => `<path class="ink" d="M3 2h40v22h-40z"/>${text(label)}`,
  };
  return `<svg viewBox="0 0 46 26" aria-hidden="true">${body[shape]()}</svg>`;
}

export function drawPalette(root) {
  root.innerHTML = GROUPS.map((group) => `<details open><summary>${group}</summary><div class="tiles">${Object.entries(INSTRUCTIONS).filter(([, d]) => d.group === group)
    .map(([type, d]) => `<button class="tile" data-insert="${type}" title="${esc(`${d.name}. ${d.help}`)}">${tileIcon(type)}<span>${esc(d.name)}</span></button>`).join('')}</div></details>`).join('');
}
