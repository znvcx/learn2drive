// L'étape en cours et ce qu'il faut travailler : ce que montrent l'accueil et la page de sortie.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn2drive-learners-'));
process.env.DATA_DIR = dir;
process.env.APP_SECRET = 'y'.repeat(40);

const { db, q } = await import('../src/db/index.js');
const { createLearner, insertTree, detail, summary } = await import('../src/services/learners.js');

const family = q.run('INSERT INTO families DEFAULT VALUES').lastInsertRowid;
const parent = { kind: 'parent', family_id: family };

test.after(() => {
  db.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});

/** Un suivi dont les leçons ont le niveau donné. `focus` y désigne les leçons par leur titre. */
function follow(stages, levels = {}, planned = []) {
  const l = createLearner(parent, { name: 'Test', plan: 'empty' });
  insertTree(l.id, null, stages);
  for (const [title, level] of Object.entries(levels)) assert.equal(q.run('UPDATE lessons SET level = ? WHERE learner_id = ? AND title = ?', level, l.id, title).changes, 1, title);
  for (const title of planned) assert.equal(q.run('UPDATE lessons SET planned = 1 WHERE learner_id = ? AND title = ?', l.id, title).changes, 1, title);
  const d = detail(l);
  const name = (id) => id && d.lessons.find((x) => x.id === id).title;
  const f = d.focus;
  return { focus: { ...f, stage: name(f.stage), nextStage: name(f.nextStage), planned: f.planned.map(name), rework: f.rework.map(name), next: f.next.map(name) }, stats: d.stats, home: summary(l).focus };
}
const stage = (title, ...lessons) => ({ title, lessons: lessons.map((x) => (typeof x === 'string' ? { title: x } : x)) });

test('étape en cours : la première inachevée, et la suivante saute les étapes déjà acquises', () => {
  const { focus, home } = follow([stage('A', 'a1'), stage('B', 'b1', 'b2'), stage('C', 'c1'), stage('D', 'd1')], { a1: 'acquired', b1: 'acquired', c1: 'acquired' });
  assert.deepEqual(focus, { stage: 'B', number: 2, stages: 4, nextStage: 'D', planned: [], rework: [], next: ['b2'] });
  assert.deepEqual(home, { number: 2, stages: 4, stage: 'B', rework: 0 });
});

test('suite de l’étape : les leçons en progrès d’abord, trois au plus, jamais celles d’une autre étape', () => {
  const { focus } = follow([stage('A', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'), stage('B', 'b1', 'b2')], { a1: 'acquired', a5: 'progress', a6: 'rework', b1: 'progress', b2: 'rework' });
  assert.deepEqual(focus.next, ['a5', 'a2', 'a3']);
  // Un point à retravailler compte, lui, quelle que soit son étape.
  assert.deepEqual(focus.rework, ['a6', 'b2']);
});

test('leçon choisie par un parent : dans une seule liste, même acquise ou dans une autre étape', () => {
  const { focus, home } = follow([stage('A', 'a1', 'a2', 'a3'), stage('B', 'b1')], { a1: 'rework', a2: 'progress', b1: 'acquired' }, ['a1', 'a2', 'b1']);
  assert.deepEqual(focus.planned, ['a1', 'a2', 'b1']);
  assert.deepEqual(focus.rework, []);
  assert.deepEqual(focus.next, ['a3']);
  // L'accueil compte tous les points à retravailler, choisis ou non.
  assert.equal(home.rework, 1);
});

test('sous-leçons : seules les feuilles comptent, le niveau gardé par leur leçon est ignoré', () => {
  const { focus, stats, home } = follow([stage('A', stage('a1', 'a1x', 'a1y')), stage('B', 'b1')], { a1: 'rework', a1x: 'acquired', a1y: 'acquired' }, ['a1']);
  assert.equal(focus.stage, 'B');
  assert.deepEqual([focus.planned, focus.rework, focus.next], [[], [], ['b1']]);
  assert.equal(home.rework, 0);
  assert.deepEqual([stats.lessons, stats.acquired], [3, 2]);
});

test('étape sans leçon : elle se travaille elle-même', () => {
  const { focus } = follow([stage('A'), stage('B', 'b1')]);
  assert.deepEqual([focus.stage, focus.nextStage, focus.next], ['A', 'B', ['A']]);
});

test('programme vide ou terminé : aucune étape en cours', () => {
  const none = { stage: null, number: 0, nextStage: null, planned: [], rework: [], next: [] };
  assert.deepEqual(follow([]).focus, { ...none, stages: 0 });
  assert.deepEqual(follow([stage('A', 'a1'), stage('B', 'b1')], { a1: 'acquired', b1: 'acquired' }).focus, { ...none, stages: 2 });
});
