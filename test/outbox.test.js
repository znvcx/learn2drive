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

const { flushDrives, queueDrive, sendDrive, waitingDrives } = await import('../public/js/outbox.js');
const { bodyToDraft, createDraft, draftToBody } = await import('../public/js/draft.js');

test('envoi : une erreur de proxy ou de tunnel compte comme une coupure, pas une erreur de l’application', async (t) => {
  let answer;
  t.mock.method(globalThis, 'fetch', async () => answer());
  for (const status of [500, 502, 521, 530]) {
    answer = () => new Response('<h1>Erreur</h1>', { status });
    await assert.rejects(sendDrive('enfant', {}), { status: 0 });
  }
  answer = () => Response.json({ error: 'Erreur interne du serveur.' }, { status: 500 });
  await assert.rejects(sendDrive('enfant', {}), { status: 500, fromApp: true });
});

test('file des sorties : un 404 qui ne vient pas de l’application ne retire rien', async (t) => {
  queueDrive('enfant', { id: 'sortie', date: '2026-01-01' });
  t.mock.method(globalThis, 'fetch', async () => new Response('<h1>Not Found</h1>', { status: 404 }));
  assert.equal(await flushDrives(), 0);
  assert.equal(waitingDrives().length, 1);
});

test('brouillon de sortie : conversion aller-retour fidèle', () => {
  const d = createDraft('enfant-1', { id: 'drv-1', date: '2026-05-01', items: [{ lesson: 'l1', level: 'progress', text: 'Bien' }, { lesson: 'l2', level: null, text: '   ' }] });
  Object.assign(d, { minutes: '45', km: '18,5', tags: ['rain'], note: 'Calme' });
  const body = draftToBody(d);
  assert.equal(body.remarks.length, 1);
  assert.deepEqual(bodyToDraft('enfant-1', body), {
    learner: 'enfant-1',
    id: 'drv-1',
    date: '2026-05-01',
    startedAt: null,
    minutes: '45',
    km: '18,5',
    tags: ['rain'],
    note: 'Calme',
    items: [{ lesson: 'l1', level: 'progress', text: 'Bien' }],
  });
});
