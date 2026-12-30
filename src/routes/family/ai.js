// Demandes à l'IA et suppression des conseils enregistrés.
import { Router } from 'express';
import { cleanText } from '../../lib/util.js';
import { rateLimit, requireParent } from '../../lib/auth.js';
import * as L from '../../services/learners.js';
import * as ai from '../../services/ai.js';

export const router = Router();
router.use(requireParent);

const learner = (req) => L.learnerFor(req.user, req.params.id);
const send = (req, res, learnerUuid, extra = {}) => res.json({ ...L.detail(L.learnerFor(req.user, learnerUuid)), ...extra });

const aiLimit = (req, _res, next) => {
  rateLimit(`ai:${req.user.id}`, 40, 3600_000, 'Beaucoup de demandes à l’IA en peu de temps. Réessaie dans un moment.');
  req.body.wish = cleanText(req.body.wish, 1500);
  next();
};
router.post('/learners/:id/ai/plan', aiLimit, async (req, res) => res.json(await ai.proposePlan(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/improve', aiLimit, async (req, res) => res.json(await ai.improvePlan(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/outing', aiLimit, async (req, res) => {
  send(req, res, req.params.id, await ai.prepareDrive(req.user, learner(req), req.body));
});
router.post('/learners/:id/ai/debrief', aiLimit, async (req, res) => res.json(await ai.readDebrief(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/ask', aiLimit, async (req, res) => res.json(await ai.answer(req.user, learner(req), req.body)));
router.post('/lessons/:id/ai/detail', aiLimit, async (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  res.json(await ai.detailLesson(req.user, L.learnerFor(req.user, row.learner_uuid), row));
});
router.post('/lessons/:id/ai/advice', aiLimit, async (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  send(req, res, row.learner_uuid, await ai.adviseLesson(req.user, L.learnerFor(req.user, row.learner_uuid), row));
});
router.delete('/advice/:id', (req, res) => {
  send(req, res, L.deleteAdvice(req.user, req.params.id));
});
