// Remarques et ressentis (parent ou élève).
import { Router } from 'express';
import * as L from '../../services/learners.js';

export const router = Router();

const send = (req, res, learnerUuid) => res.json(L.detail(L.learnerFor(req.user, learnerUuid)));

router.post('/lessons/:id/remarks', (req, res) => {
  const row = L.memberLessonFor(req.user, req.params.id);
  L.addRemark(req.user, row, req.body);
  send(req, res, row.learner_uuid);
});
router.post('/drives/:id/remarks', (req, res) => {
  const row = L.memberDriveFor(req.user, req.params.id);
  L.addDriveRemark(req.user, row, req.body);
  send(req, res, row.learner_uuid);
});
router.patch('/remarks/:id', (req, res) => {
  const row = L.remarkFor(req.user, req.params.id);
  L.updateRemark(req.user, row, req.body);
  send(req, res, row.learner_uuid);
});
router.delete('/remarks/:id', (req, res) => {
  const row = L.remarkFor(req.user, req.params.id);
  L.deleteRemark(req.user, row);
  send(req, res, row.learner_uuid);
});
