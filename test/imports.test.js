// Vérifie que tous les imports relatifs de scripts/, src/ et public/js/ désignent un fichier et des exports existants.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['scripts', 'src', 'public/js'];

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(mjs|js)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/gm, '$1');
}

function getExports(file, seen = new Set()) {
  if (seen.has(file)) return { named: new Set(), hasDefault: false, star: false };
  seen.add(file);
  const src = stripComments(fs.readFileSync(file, 'utf8'));
  const named = new Set();
  let hasDefault = false;
  let star = false;

  for (const m of src.matchAll(/\bexport\s+default\b/g)) {
    if (m) hasDefault = true;
  }
  for (const m of src.matchAll(/\bexport\s+(?:async\s+)?(?:function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/g)) {
    named.add(m[1]);
  }
  for (const m of src.matchAll(/\bexport\s*\{([^}]+)\}(?:\s*from\s*['"]([^'"]+)['"])?/g)) {
    for (const part of m[1].split(',')) {
      const item = part.trim();
      if (!item) continue;
      const asMatch = item.match(/^(?:type\s+)?[A-Za-z_$][\w$]*\s+as\s+([A-Za-z_$][\w$]*)$/);
      named.add(asMatch ? asMatch[1] : item.replace(/^type\s+/, ''));
    }
  }
  for (const m of src.matchAll(/\bexport\s*\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s*['"]([^'"]+)['"]/g)) {
    named.add(m[1]);
  }
  for (const m of src.matchAll(/\bexport\s*\*\s+from\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const target = path.resolve(path.dirname(file), m[1]);
    if (fs.existsSync(target)) {
      const sub = getExports(target, seen);
      for (const n of sub.named) named.add(n);
      if (sub.star) star = true;
    } else {
      star = true;
    }
  }
  return { named, hasDefault, star };
}

function parseNamedSpecifiers(list) {
  return list
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^([A-Za-z_$][\w$]*)\s+as\s+[A-Za-z_$][\w$]*$/);
      return m ? m[1] : s;
    });
}

test('imports relatifs : fichiers et exports existent dans scripts/, src/ et public/js/', () => {
  const files = DIRS.flatMap((d) => listFiles(path.join(ROOT, d)));
  assert.ok(files.length > 0);
  const errors = [];

  for (const file of files) {
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');
    const src = stripComments(fs.readFileSync(file, 'utf8'));

    // Imports et re-exports statiques
    for (const m of src.matchAll(/^[ \t]*(import|export)\s+(?:((?:[^;'"]|\{[^}]*\})*?)\s+from\s+)?['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const clause = (m[2] || '').trim();
      const spec = m[3];
      const target = path.resolve(path.dirname(file), spec);
      if (!fs.existsSync(target)) {
        errors.push(`${rel} -> fichier introuvable : ${spec}`);
        continue;
      }
      if (!clause || m[1] === 'export') continue;
      const ex = getExports(target);
      if (clause.includes('* as ')) continue;
      const brace = clause.match(/\{([^}]+)\}/);
      if (brace) {
        for (const name of parseNamedSpecifiers(brace[1])) {
          if (!ex.named.has(name) && !ex.star) {
            errors.push(`${rel} -> export « ${name} » absent de ${spec}`);
          }
        }
      }
      const beforeBrace = clause.replace(/\{[^}]*\}/, '').replace(/,/g, '').trim();
      if (beforeBrace && !ex.hasDefault && !ex.star) {
        errors.push(`${rel} -> export default absent de ${spec}`);
      }
    }

    // Imports dynamiques relatifs
    for (const m of src.matchAll(/\bimport\s*\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      const spec = m[1];
      const target = path.resolve(path.dirname(file), spec);
      if (!fs.existsSync(target)) errors.push(`${rel} -> fichier introuvable (import dynamique) : ${spec}`);
    }
  }

  assert.deepEqual(errors, []);
});
