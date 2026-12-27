import { test } from 'node:test';
import assert from 'node:assert/strict';

// Juste ce qu'il faut du navigateur pour charger la file d'envoi.
const kept = new Map();
globalThis.localStorage = {
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => kept.set(k, v),
  removeItem: (k) => kept.delete(k),
};
globalThis.window = { dispatchEvent() {} };
globalThis.location = { hash: '' };
const node = { append() {}, remove() {}, addEventListener() {}, querySelector: () => null, classList: { add() {} }, style: {} };
globalThis.document = { addEventListener() {}, getElementById: () => node, querySelector: () => node, createElement: () => ({ ...node }) };

const { flushDrives, queueDrive, waitingDrives } = await import('../public/js/outbox.js');

test('file des sorties : un 404 qui ne vient pas de l’application ne retire rien', async (t) => {
  queueDrive('enfant', { id: 'sortie', date: '2026-01-01' });
  t.mock.method(globalThis, 'fetch', async () => new Response('<h1>Not Found</h1>', { status: 404 }));
  assert.equal(await flushDrives(), 0);
  assert.equal(waitingDrives().length, 1);
});
