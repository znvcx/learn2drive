// La famille et le suivi de chaque enfant. Lecture pour tous ses membres, modification pour les parents seulement.
import { Router } from 'express';
import { HttpError } from '../lib/util.js';
import { requireParent } from '../lib/auth.js';
import { createFamily, members } from '../services/families.js';
import * as L from '../services/learners.js';
import { mePayload } from '../services/users.js';
import { router as remarkRoutes } from './family/remarks.js';
import { router as memberRoutes } from './family/members.js';
import { router as learnerRoutes } from './family/learners.js';
import { router as driveRoutes } from './family/drives.js';
import { router as aiRoutes } from './family/ai.js';

export const router = Router();

// ---------------------------------------------------------------- lecture

router.get('/home', (req, res) => {
  if (!req.user.family_id) return res.json({ learners: [], members: [] });
  res.json({ learners: L.learnersOf(req.user), members: req.user.kind === 'parent' ? members(req.user.family_id) : [] });
});
router.get('/learners/:id', (req, res) => res.json(L.detail(L.learnerFor(req.user, req.params.id))));

/** Carnet de route pour un tableur. */
router.get('/learners/:id/drives.csv', (req, res) => {
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="carnet-de-conduite.csv"' });
  res.send(L.drivesCsv(L.learnerFor(req.user, req.params.id)));
});

// ---------------------------------------------------------------- remarques (parent ou élève)

router.use(remarkRoutes);

// ---------------------------------------------------------------- à partir d'ici : parents seulement

router.use(requireParent);

router.post('/family', (req, res) => {
  if (!req.user.family_id) createFamily(req.user.id);
  res.json(mePayload(req.user.id));
});
router.use((req, _res, next) => {
  if (!req.user.family_id) throw new HttpError(409, 'Crée d’abord ta famille.');
  next();
});

router.use(memberRoutes);
router.use(learnerRoutes);
router.use(driveRoutes);
router.use(aiRoutes);
