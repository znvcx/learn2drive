import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn2drive-engines-'));
process.env.DATA_DIR = dir;
process.env.APP_SECRET = 'y'.repeat(40);
process.env.PRICES_URL = '';
process.env.ALLOW_PRIVATE_URLS = 'true';

const { db, q } = await import('../src/db/index.js');
const { updateSettings } = await import('../src/services/settings.js');
const { addEngine, reserveEngines, recordUsage, usedToday, instanceSpendThisMonth } = await import('../src/services/engines.js');

const makeUser = (login, role = 'user') => {
  const f = q.run('INSERT INTO families DEFAULT VALUES').lastInsertRowid;
  const id = q.run("INSERT INTO users (uuid, login, name, role, kind, family_id) VALUES (?, ?, ?, ?, 'parent', ?)", `u-${login}`, login, login, role, f).lastInsertRowid;
  return q.one('SELECT * FROM users WHERE id = ?', id);
};

test.after(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

test('quota du jour : réservations simultanées limitées et libérées en cas d’échec', async () => {
  await addEngine(null, { provider: 'openai_compatible', baseUrl: 'http://127.0.0.1:9999/v1', model: 'test-model', priceIn: 20, priceOut: 100 });
  const engine = q.one('SELECT * FROM ai_engines WHERE user_id IS NULL LIMIT 1');
  updateSettings({ shareEngines: true, dailyQuota: 2, monthlyBudget: 0 });
  const user = makeUser('parent-quota@exemple.org');
  const admin = makeUser('admin-quota@exemple.org', 'admin');

  const slots = Array.from({ length: 5 }, () => reserveEngines(user));
  const ok = slots.filter((s) => s.chain.length > 0);
  const blocked = slots.filter((s) => s.chain.length === 0);
  assert.equal(ok.length, 2);
  assert.equal(blocked.length, 3);
  assert.ok(blocked.every((s) => s.reason === 'quota'));

  // L'administrateur n'est pas limité.
  const adminSlot = reserveEngines(admin);
  assert.equal(adminSlot.chain.length, 1);
  adminSlot.release();

  // Libérer un créneau sans usage le rend disponible ; double release sans effet.
  ok[0].release();
  ok[0].release();
  const retry = reserveEngines(user);
  assert.equal(retry.chain.length, 1);

  // Enregistrer 2 appels consommés bloque définitivement le reste de la journée.
  recordUsage({ userId: user.id, engine, kind: 'question', usage: { input: 100, output: 50 }, instance: true });
  ok[1].release();
  recordUsage({ userId: user.id, engine, kind: 'question', usage: { input: 100, output: 50 }, instance: true });
  retry.release();
  assert.equal(usedToday(user.id), 2);
  assert.equal(reserveEngines(user).reason, 'quota');
});

test('budget du mois : réservations simultanées bloquées près de la limite et libres quand il reste de la marge', () => {
  const engine = q.one('SELECT * FROM ai_engines WHERE user_id IS NULL LIMIT 1');
  const u1 = makeUser('parent-b1@exemple.org');
  const u2 = makeUser('parent-b2@exemple.org');

  // Remettre à zéro l'usage existant pour tester le premier appel sans coût connu.
  q.run('DELETE FROM usage');
  updateSettings({ shareEngines: true, dailyQuota: 0, monthlyBudget: 0.01 });

  const first = reserveEngines(u1);
  assert.equal(first.chain.length, 1);
  const concurrentUnknown = reserveEngines(u2);
  assert.equal(concurrentUnknown.chain.length, 0);
  assert.equal(concurrentUnknown.reason, 'budget');

  // Premier appel terminé : coût = (100 * 20 + 50 * 100) / 1e6 = 0.007.
  recordUsage({ userId: u1.id, engine, kind: 'question', usage: { input: 100, output: 50 }, instance: true });
  first.release();
  assert.ok(Math.abs(instanceSpendThisMonth() - 0.007) < 1e-9);

  // Près du budget (0.007 / 0.01) : un seul appel passe, le second est bloqué par la moyenne réservée.
  const near1 = reserveEngines(u1);
  assert.equal(near1.chain.length, 1);
  const near2 = reserveEngines(u2);
  assert.equal(near2.chain.length, 0);
  assert.equal(near2.reason, 'budget');
  near1.release();

  // Avec de la marge (budget = 1.00), plusieurs parents passent en même temps.
  updateSettings({ monthlyBudget: 1.0 });
  const free1 = reserveEngines(u1);
  const free2 = reserveEngines(u2);
  assert.equal(free1.chain.length, 1);
  assert.equal(free2.chain.length, 1);
  free1.release();
  free2.release();
});
