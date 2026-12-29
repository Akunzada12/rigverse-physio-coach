// Lists every English string passed to t(...) in the source, so the Urdu catalogue can be checked against it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export function sourceFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.(jsx?|mjs)$/.test(f) ? [p] : [];
  });
}

/** String literals in the first argument of every t( ... ) call. */
export function extractKeys(src) {
  const keys = new Set();
  const re = /(^|[^\w$.])[tT]\(/g;
  let m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex;
    let depth = 1;
    let arg = '';
    let inStr = null;
    for (; i < src.length && depth > 0; i++) {
      const c = src[i];
      if (inStr) {
        arg += c;
        if (c === '\\') { arg += src[++i]; continue; }
        if (c === inStr) inStr = null;
        continue;
      }
      if (c === "'" || c === '"' || c === '`') { inStr = c; arg += c; continue; }
      if (c === '(') depth++;
      if (c === ')') { depth--; if (!depth) break; }
      if (c === ',' && depth === 1) break; // end of the first argument
      arg += c;
    }
    for (const lit of arg.matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`\\])*)`/g)) {
      const s = (lit[1] ?? lit[2] ?? lit[3]).replace(/\\'/g, "'").replace(/\\"/g, '"');
      if (!s.includes('${')) keys.add(s);
    }
  }
  return keys;
}

export function allKeys(root) {
  const keys = new Set();
  for (const f of sourceFiles(root)) for (const k of extractKeys(readFileSync(f, 'utf8'))) keys.add(k);
  return keys;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const k of [...allKeys('src')].sort()) console.log(k);
}
