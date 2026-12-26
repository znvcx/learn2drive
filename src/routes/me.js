// Mon compte : prénom, mot de passe, appareils, clés d'IA, suppression.
import { Router } from 'express';
import { HttpError, cleanText } from '../lib/util.js';
import { verifyPassword } from '../lib/crypto.js';
import { checkNewPassword } from '../lib/password.js';
import { rateLimit, revokeOtherSessions, currentSessionHash, destroySession, requireParent } from '../lib/auth.js';
import { deleteUser } from '../services/families.js';
import { mePayload, updateName, changePassword, listSessions, hasOtherAdminIfShared } from '../services/users.js';
import { engineRoutes } from './engines.js';

export const router = Router();

/** Prouve que c'est bien la personne. Un compte du portail n'a pas de mot de passe : la case à cocher suffit. */
function confirmIdentity(req) {
  rateLimit(`confirm:${req.user.id}`, 10, 15 * 60_000, 'Trop de mots de passe incorrects. Réessaie dans quelques minutes.');
  if (req.user.password_hash ? !verifyPassword(String(req.body.password || ''), req.user.password_hash) : req.body.confirm !== true) throw new HttpError(403, 'Mot de passe incorrect.');
}

router.patch('/', requireParent, (req, res) => {
  const name = cleanText(req.body.name, 40);
  if (!name) throw new HttpError(400, 'Indique ton prénom.');
  updateName(req.user.id, name);
  res.json(mePayload(req.user.id));
});

router.post('/password', (req, res) => {
  if (!req.user.password_hash) throw new HttpError(400, 'Ce compte passe par le portail : il n’a pas de mot de passe ici.');
  confirmIdentity(req);
  const next = checkNewPassword(req.body.next, { email: req.user.login, name: req.user.name });
  changePassword(req.user.id, next, () => revokeOtherSessions(req, req.user.id));
  res.json({ ok: true });
});

router.get('/sessions', (req, res) => {
  res.json({ sessions: listSessions(req.user.id, currentSessionHash(req)) });
});
router.delete('/sessions', (req, res) => res.json({ closed: revokeOtherSessions(req, req.user.id) }));

router.use('/engines', requireParent, engineRoutes((req) => req.user.id));

router.delete('/', requireParent, (req, res) => {
  confirmIdentity(req);
  if (!hasOtherAdminIfShared(req.user)) throw new HttpError(400, "Nomme d'abord un autre administrateur.");
  destroySession(req, res);
  deleteUser(req.user.id);
  res.json({ ok: true });
});
