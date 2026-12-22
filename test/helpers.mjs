// Démarre l'application dans un dossier temporaire, avec un faux moteur IA compatible OpenAI.
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const root = path.resolve(import.meta.dirname, '..');
const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

export async function startApp(env = {}) {
  const llm = { asked: [], reply: () => ({}), url: '' };
  const fake = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.url.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'faux' }] }));
      const prompt = JSON.parse(raw).messages.map((m) => m.content).join('\n');
      llm.asked.push(prompt);
      const out = llm.reply(prompt);
      if (out === null) return res.writeHead(500).end('{}');
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  llm.url = `http://127.0.0.1:${fake.address().port}/v1`;

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn2drive-test-'));
  const port = await freePort();
  const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/server.js'], {
    cwd: root,
    env: { ...process.env, DATA_DIR: dir, APP_SECRET: 'x'.repeat(40), PORT: String(port), HOST: '127.0.0.1', PRICES_URL: '', ALLOW_PRIVATE_URLS: 'true', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let errors = '';
  child.stderr.on('data', (d) => (errors += d));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`démarrage trop long\n${errors}`)), 20_000);
    child.stdout.on('data', (d) => String(d).includes('tourne sur') && (clearTimeout(timer), resolve()));
    child.on('exit', (c) => reject(new Error(`arrêt ${c}\n${errors}`)));
  });
  const base = `http://127.0.0.1:${port}`;
  let n = 0;

  /** Un navigateur : garde son cookie, envoie l'en-tête attendu. */
  function browser() {
    let cookie = '';
    // Une adresse par navigateur : les inscriptions sont limitées par adresse.
    const ip = `10.0.0.${++n}`;
    const call = async (method, url, body, headers = { 'x-learn2drive': '1' }) => {
      const res = await fetch(`${base}/api${url}`, { method, headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie, ...headers }, body: body && JSON.stringify(body) });
      const set = res.headers.getSetCookie()[0];
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let data = {};
      try {
        data = JSON.parse(text);
      } catch {
        // Réponse qui n'est pas du JSON (CSV) : seul le texte compte.
      }
      return { status: res.status, data, text };
    };
    const ok = (method) => async (url, body) => {
      const r = await call(method, url, body);
      assert.ok(r.status < 300, `${method} ${url} : ${r.status} ${r.text.slice(0, 300)}`);
      return r.data;
    };
    return { call, get: ok('GET'), post: ok('POST'), patch: ok('PATCH'), del: ok('DELETE') };
  }
  const parent = async (name, extra = {}) => {
    const b = browser();
    await b.post('/auth/register', { name, login: `${name.toLowerCase()}@exemple.org`, password: 'trois mots sans lien 42', ...extra });
    return b;
  };
  return {
    base,
    llm,
    browser,
    parent,
    errors: () => errors,
    async stop() {
      const gone = new Promise((r) => child.once('exit', r));
      child.kill();
      await gone;
      fake.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}
export const token = (p) => p.split('/').at(-1);
