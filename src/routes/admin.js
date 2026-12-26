// Administration de l'instance : réglages, moteurs communs, comptes. Le contenu des familles n'y apparaît pas.
import { Router } from 'express';
import { config } from '../config.js';
import { HttpError } from '../lib/util.js';
import { allSettings, updateSettings } from '../services/settings.js';
import { instanceSpendThisMonth } from '../services/engines.js';
import { deleteUser } from '../services/families.js';
import { listUsers, findByUuid, updateUserAccess, createResetToken } from '../services/users.js';
import { engineRoutes } from './engines.js';

export const router = Router();

router.get('/', (_req, res) => res.json({ settings: allSettings(), users: listUsers(), spent: instanceSpendThisMonth(), sso: !!config.sso.header }));
router.patch('/settings', (req, res) => res.json({ settings: updateSettings(req.body) }));
router.use('/engines', engineRoutes(() => null));

function target(req) {
  const u = findByUuid(req.params.id);
  if (!u) throw new HttpError(404, 'Compte introuvable.');
  return u;
}
router.patch('/users/:id', (req, res) => {
  const u = target(req);
  if (u.id === req.user.id) throw new HttpError(400, 'Tu ne peux pas changer ton propre accès.');
  updateUserAccess(u, { disabled: req.body.disabled, role: req.body.role });
  res.json({ users: listUsers() });
});
router.post('/users/:id/reset-link', (req, res) => {
  const u = target(req);
  if (!u.password_hash) throw new HttpError(400, 'Ce compte passe par le portail : il n’a pas de mot de passe ici.');
  res.json(createResetToken(u.id, { byAdmin: true }));
});
router.delete('/users/:id', (req, res) => {
  const u = target(req);
  if (u.id === req.user.id) throw new HttpError(400, 'Supprime ton propre compte depuis Réglages.');
  deleteUser(u.id);
  res.json({ users: listUsers() });
});
