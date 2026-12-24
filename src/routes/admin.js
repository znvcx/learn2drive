// Administration de l'instance : réglages, moteurs communs, comptes. Le contenu des familles n'y apparaît pas.
import { Router } from 'express';
import { q } from '../db/index.js';
import { config } from '../config.js';
import { HttpError } from '../lib/util.js';
import { allSettings, updateSettings } from '../services/settings.js';
import { instanceSpendThisMonth } from '../services/engines.js';
import { deleteUser } from '../services/families.js';
import { createResetToken } from './auth.js';
import { engineRoutes } from './engines.js';

export const router = Router();

const users = () =>
  q.all('SELECT uuid, login, name, role, kind, family_id, sso_user, disabled, last_seen_at, password_hash <> \'\' AS has_password FROM users ORDER BY family_id, kind DESC, id')
    .map((u) => ({ id: u.uuid, login: u.login, name: u.name, role: u.role, kind: u.kind, family: u.family_id, portal: !!u.sso_user, disabled: !!u.disabled, hasPassword: !!u.has_password, lastSeenAt: u.last_seen_at }));

router.get('/', (_req, res) => res.json({ settings: allSettings(), users: users(), spent: instanceSpendThisMonth(), sso: !!config.sso.header }));
router.patch('/settings', (req, res) => res.json({ settings: updateSettings(req.body) }));
router.use('/engines', engineRoutes(() => null));

function target(req) {
  const u = q.one('SELECT * FROM users WHERE uuid = ?', req.params.id);
  if (!u) throw new HttpError(404, 'Compte introuvable.');
  return u;
}
router.patch('/users/:id', (req, res) => {
  const u = target(req);
  if (u.id === req.user.id) throw new HttpError(400, 'Tu ne peux pas changer ton propre accès.');
  if (typeof req.body.disabled === 'boolean') {
    q.run('UPDATE users SET disabled = ? WHERE id = ?', req.body.disabled, u.id);
    if (req.body.disabled) q.run('DELETE FROM sessions WHERE user_id = ?', u.id);
  }
  if (['admin', 'user'].includes(req.body.role)) {
    if (u.kind !== 'parent') throw new HttpError(400, 'Un enfant ne peut pas être administrateur.');
    q.run('UPDATE users SET role = ? WHERE id = ?', req.body.role, u.id);
  }
  res.json({ users: users() });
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
  res.json({ users: users() });
});
