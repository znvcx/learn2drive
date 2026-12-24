// Mon compte : prénom, mot de passe, appareils, clés d'IA, suppression.
import { Router } from 'express';
import { q, tx } from '../db/index.js';
import { HttpError, cleanText } from '../lib/util.js';
import { verifyPassword, hashPassword } from '../lib/crypto.js';
import { checkNewPassword } from '../lib/password.js';
import { rateLimit, revokeOtherSessions, currentSessionHash, destroySession, requireParent } from '../lib/auth.js';
import { deleteUser } from '../services/families.js';
import { mePayload } from './auth.js';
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
  q.run('UPDATE users SET name = ? WHERE id = ?', name, req.user.id);
  res.json(mePayload(req.user.id));
});

router.post('/password', (req, res) => {
  if (!req.user.password_hash) throw new HttpError(400, 'Ce compte passe par le portail : il n’a pas de mot de passe ici.');
  confirmIdentity(req);
  const next = checkNewPassword(req.body.next, { email: req.user.login, name: req.user.name });
  const hash = hashPassword(next);
  tx(() => {
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, req.user.id);
    q.run('DELETE FROM reset_tokens WHERE user_id = ?', req.user.id);
    revokeOtherSessions(req, req.user.id);
  });
  res.json({ ok: true });
});

router.get('/sessions', (req, res) => {
  const here = currentSessionHash(req);
  const rows = q.all('SELECT token_hash, device, last_used_at, created_at FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_used_at, created_at) DESC', req.user.id);
  res.json({ sessions: rows.map((s) => ({ device: s.device || 'Navigateur', usedAt: s.last_used_at || s.created_at, here: s.token_hash === here })) });
});
router.delete('/sessions', (req, res) => res.json({ closed: revokeOtherSessions(req, req.user.id) }));

router.use('/engines', requireParent, engineRoutes((req) => req.user.id));

router.delete('/', requireParent, (req, res) => {
  confirmIdentity(req);
  if (req.user.role === 'admin' && q.one('SELECT COUNT(*) AS n FROM users WHERE family_id IS NOT ?', req.user.family_id).n) {
    if (!q.one("SELECT 1 FROM users WHERE role = 'admin' AND disabled = 0 AND id <> ?", req.user.id)) throw new HttpError(400, "Nomme d'abord un autre administrateur.");
  }
  destroySession(req, res);
  deleteUser(req.user.id);
  res.json({ ok: true });
});
