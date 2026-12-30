// Membres de la famille, invitations et liens de réinitialisation enfant.
import { Router } from 'express';
import { HttpError } from '../../lib/util.js';
import { rateLimit, requireParent } from '../../lib/auth.js';
import { createInvite, removeMember } from '../../services/families.js';
import { createResetToken, findResettableLearner } from '../../services/users.js';

export const router = Router();
router.use(requireParent);

router.post('/family/invites', (req, res) => {
  rateLimit(`invite:${req.user.id}`, 40, 3600_000);
  res.status(201).json(createInvite(req.user, req.body.learner));
});
router.delete('/family/members/:id', (req, res) => {
  removeMember(req.user, req.params.id);
  res.json({ ok: true });
});
/** Mot de passe oublié par un enfant : son parent lui donne un lien. */
router.post('/family/members/:id/reset-link', (req, res) => {
  const m = findResettableLearner(req.params.id, req.user.family_id);
  if (!m) throw new HttpError(404, 'Compte introuvable.');
  res.json(createResetToken(m.id));
});
