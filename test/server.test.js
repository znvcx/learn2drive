import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('un port déjà pris arrête le démarrage avec une erreur lisible', async (t) => {
  const busy = net.createServer();
  await new Promise((r) => busy.listen(0, '127.0.0.1', r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn2drive-test-'));
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, DATA_DIR: dir, APP_SECRET: 'x'.repeat(40), PORT: String(busy.address().port), HOST: '127.0.0.1', PRICES_URL: '', TELEMETRY_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 20_000,
  });
  t.after(() => {
    child.kill();
    busy.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  let out = '';
  let errors = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (errors += d));
  const code = await new Promise((r) => child.on('close', r));
  assert.equal(code, 1, errors);
  assert.match(errors, /déjà utilisé/);
  assert.doesNotMatch(out, /tourne sur/);
});
