// Puts the whole page into one HTML file that opens by double-clicking.
// A page opened from disk may not load modules, so every module becomes a
// function that hands its exports to the modules that need them.
// node tools/build.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT = /^import\s*\{([^}]*)\}\s*from\s*'([^']+)';?[ \t]*$/gm;
const EXPORT = /^export\s+(?=(?:async\s+)?(?:class|function\*?|const|let)\s+([\w$]+))/gm;

const names = (list) => list.split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+as\s+/));

export function bundle(entry) {
  const done = new Map();
  const parts = [];
  const add = (file) => {
    if (done.has(file)) return done.get(file);
    done.set(file, null);
    const out = [];
    let code = fs.readFileSync(file, 'utf8').replace(IMPORT, (_, list, from) => {
      const id = add(path.resolve(path.dirname(file), from));
      if (!id) throw new Error(`${file} and ${from} import each other`);
      return `const { ${names(list).map(([a, b]) => (b ? `${a}: ${b}` : a)).join(', ')} } = ${id};`;
    });
    code = code.replace(EXPORT, (_, name) => { out.push(name); return ''; });
    const left = code.match(/^(import|export)\b.*$/m);
    if (left) throw new Error(`${file}: cannot bundle "${left[0]}"`);
    const id = `module${parts.length + 1}`;
    parts.push(`// ${path.relative(root, file).replaceAll('\\', '/')}\nconst ${id} = (() => {\n${code.trim()}\nreturn { ${out.join(', ')} };\n})();`);
    done.set(file, id);
    return id;
  };
  add(entry);
  return `'use strict';\n${parts.join('\n\n')}\n`;
}

export function buildPage() {
  const read = (name) => fs.readFileSync(path.join(root, 'src/app', name), 'utf8');
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  return read('page.html')
    .replace('/* STYLE */', () => read('style.css').trim())
    .replaceAll('%VERSION%', () => version)
    .replace('/* CODE */', () => bundle(path.join(root, 'src/app/main.js')).replaceAll('</script', '<\\/script'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = path.join(root, 'plc-simulator.html');
  const html = buildPage();
  fs.writeFileSync(out, html);
  console.log(`${path.relative(root, out)}: ${Math.round(html.length / 1024)} kB`);
}
