// Sorties en voiture.
import { Router } from 'express';
import { requireParent } from '../../lib/auth.js';
import * as L from '../../services/learners.js';

export const router = Router();
router.use(requireParent);

const learner = (req) => L.learnerFor(req.user, req.params.id);
const send = (req, res, learnerUuid, extra = {}) => res.json({ ...L.detail(L.learnerFor(req.user, learnerUuid)), ...extra });

router.post('/learners/:id/drives', (req, res) => {
  const l = learner(req);
  const created = L.addDrive(req.user, l, req.body);
  send(req, res, l.uuid, { created });
});
router.patch('/drives/:id', (req, res) => {
  const row = L.driveFor(req.user, req.params.id);
  L.updateDrive(row, req.body);
  send(req, res, row.learner_uuid);
});
router.delete('/drives/:id', (req, res) => {
  const row = L.driveFor(req.user, req.params.id);
  L.deleteDrive(row);
  send(req, res, row.learner_uuid);
});
