// Sorties en voiture.
import { Router } from 'express';
import { requireParent } from '../../lib/auth.js';
import * as L from '../../services/learners.js';
import { learner, send } from './shared.js';

export const router = Router();
router.use(requireParent);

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
