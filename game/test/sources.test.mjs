// Every file of the game and its tools parses (a name declared twice, a bracket short): the game
// would not start at all, and nothing else here loads them all
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['src', 'tools', 'electron', 'test'].filter((d) => fs.existsSync(root + d))
  .flatMap((d) => fs.readdirSync(root + d, { recursive: true }).filter((f) => /\.(m?js|cjs)$/.test(f)).map((f) => `${d}/${f}`));

test('every source file parses', () => {
  for (const f of files) {
    try { execFileSync(process.execPath, ['--check', root + f], { stdio: 'pipe' }); }
    catch (e) { assert.fail(`${f}: ${String(e.stderr).split('\n').slice(0, 5).join('\n')}`); }
  }
});

test('every import names something that file exports', () => {
  for (const f of files.filter((x) => x.startsWith('src/'))) {
    const text = fs.readFileSync(root + f, 'utf8');
    for (const [, names, from] of text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']+\.js)'/g)) {
      const path = fileURLToPath(new URL(from, `file://${root}${f}`));
      assert.ok(fs.existsSync(path), `${f}: no file ${from}`);
      const there = fs.readFileSync(path, 'utf8');
      for (const n of names.split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean)) {
        assert.match(there, new RegExp(`export\\s+(async\\s+)?(function\\*?|const|let|class)\\s+${n}\\b|export\\s*\\{[^}]*\\b${n}\\b`), `${f}: ${from} exports no ${n}`);
      }
    }
  }
});
