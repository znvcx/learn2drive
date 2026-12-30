// Enfants suivis, programmes et leçons.
import { Router } from 'express';
import { HttpError } from '../../lib/util.js';
import { requireParent } from '../../lib/auth.js';
import * as L from '../../services/learners.js';
import { programFor } from '../../data/program.js';

export const router = Router();
router.use(requireParent);

const learner = (req) => L.learnerFor(req.user, req.params.id);
const send = (req, res, learnerUuid, extra = {}) => res.json({ ...L.detail(L.learnerFor(req.user, learnerUuid)), ...extra });

router.post('/learners', (req, res) => {
  const l = L.createLearner(req.user, req.body);
  res.status(201).json(L.detail(l));
});
router.patch('/learners/:id', (req, res) => {
  L.updateLearner(learner(req), req.body);
  send(req, res, req.params.id);
});
router.delete('/learners/:id', (req, res) => {
  L.deleteLearner(learner(req));
  res.json({ ok: true });
});

/** Adopte un programme : celui de l'IA (stages), ou le programme intégré. mode : 'replace' ou 'append'. */
router.post('/learners/:id/plan', (req, res) => {
  const l = learner(req);
  const stages = req.body.builtin === true ? programFor(l) : req.body.stages;
  const tree = L.sanitizePlanTree(stages);
  if (!tree.length) throw new HttpError(400, 'Ce programme est vide.');
  if (req.body.mode === 'append') L.insertTree(l.id, null, tree);
  else L.replacePlan(l, tree);
  send(req, res, l.uuid);
});

/** Ajoute plusieurs leçons proposées par l'IA, chacune à sa place. */
router.post('/learners/:id/lessons/batch', (req, res) => {
  const l = learner(req);
  L.addLessonsBatch(l, req.body.lessons);
  send(req, res, l.uuid);
});
router.post('/learners/:id/lessons', (req, res) => {
  const l = learner(req);
  const created = L.addLesson(l, req.body);
  send(req, res, l.uuid, { created });
});
router.patch('/lessons/:id', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.updateLesson(row, req.body);
  send(req, res, row.learner_uuid);
});
router.delete('/lessons/:id', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.deleteLesson(row);
  send(req, res, row.learner_uuid);
});
router.post('/lessons/:id/move', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.moveLesson(row, req.body);
  send(req, res, row.learner_uuid);
});
router.post('/lessons/:id/plan', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.planLesson(row, req.body.on);
  send(req, res, row.learner_uuid);
});
