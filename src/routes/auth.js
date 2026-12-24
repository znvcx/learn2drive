import { Router } from 'express';
import crypto from 'node:crypto';
import { q, tx, uuid, now } from '../db/index.js';
import { config } from '../config.js';
import { hashPassword, verifyPassword, needsRehash, safeEqual, sha256, randomToken } from '../lib/crypto.js';
import { createSession, destroySession, rateLimit, requireAuth } from '../lib/auth.js';
import { HttpError, cleanText } from '../lib/util.js';
import { checkNewPassword, EMAIL_RE } from '../lib/password.js';
import { getSetting } from '../services/settings.js';
import { enginesFor, familyUsage, usedToday } from '../services/engines.js';
import { createFamily, findInvite, acceptInvite } from '../services/families.js';

export const router = Router();

// Haché factice : un identifiant inconnu coûte le même calcul qu'un vrai compte (pas d'énumération par le temps de réponse).
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));
const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

export const adminExists = () => !!q.one("SELECT 1 FROM users WHERE role = 'admin' AND disabled = 0");

export function mePayload(userId) {
  const u = q.one('SELECT * FROM users WHERE id = ?', userId);
  const parent = u.kind === 'parent';
  const engines = parent ? enginesFor(u) : { chain: [], reason: null };
  const quota = getSetting('dailyQuota');
  return {
    user: { id: u.uuid, login: u.login, name: u.name, role: u.role, kind: u.kind, hasFamily: !!u.family_id, hasPassword: !!u.password_hash, sso: !!u.sso_user },
    portal: u.sso_user ? config.sso.portal || null : null,
    ai: { available: engines.chain.length > 0, instance: !!engines.instance, reason: engines.reason, month: parent && u.family_id ? familyUsage(u.family_id) : null, quota: engines.instance && u.role !== 'admin' && quota > 0 ? { limit: quota, used: usedToday(u.id) } : null },
  };
}

router.post('/register', (req, res) => {
  const code = cleanText(req.body.setupCode, 200);
  if (code) rateLimit(`setup:${req.ip}`, 8, 3600_000);
  const codeOk = !!config.setupCode && !!code && safeEqual(code, config.setupCode);
  if (code && config.setupCode && !codeOk) throw new HttpError(403, "Ce code d'installation n'est pas le bon.");
  const invite = req.body.invite ? findInvite(req.body.invite) : null;
  const child = !!invite?.learner_id;
  // Sans code configuré (installation locale), le tout premier compte devient administrateur.
  const admin = !child && !adminExists() && (codeOk || (!config.setupCode && !q.one('SELECT 1 FROM users LIMIT 1')));
  // Une invitation valable ouvre la porte même quand les inscriptions publiques sont fermées.
  if (!getSetting('registration') && !admin && !invite) throw new HttpError(403, 'Les inscriptions sont fermées ici. Demande une invitation.');

  const login = cleanText(req.body.login, 254).toLowerCase();
  const name = child ? invite.learner_name : cleanText(req.body.name, 40);
  const password = String(req.body.password || '');
  if (!name) throw new HttpError(400, 'Indique ton prénom.');
  if (child ? !LOGIN_RE.test(login) && !EMAIL_RE.test(login) : !EMAIL_RE.test(login)) {
    throw new HttpError(400, child ? 'L’identifiant doit faire au moins 3 caractères : lettres sans accent, chiffres, point ou tiret.' : "L'adresse e-mail n'est pas valide.");
  }
  checkNewPassword(password, { email: login, name });
  rateLimit(`register:${req.ip}`, 10, 3600_000);
  if (q.one('SELECT 1 FROM users WHERE login = ?', login)) throw new HttpError(409, child ? 'Cet identifiant est déjà pris. Essaie avec un chiffre ou ton nom.' : 'Un compte existe déjà avec cette adresse.');
  const hash = hashPassword(password);
  const id = tx(() => {
    const rowId = q.run('INSERT INTO users (uuid, login, name, password_hash, role, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)', uuid(), login, name, hash, admin ? 'admin' : 'user', now()).lastInsertRowid;
    if (invite) acceptInvite(req.body.invite, q.one('SELECT * FROM users WHERE id = ?', rowId));
    else createFamily(rowId);
    return rowId;
  });
  createSession(res, id);
  res.status(201).json(mePayload(id));
});

router.post('/login', (req, res) => {
  const login = cleanText(req.body.login, 254).toLowerCase();
  const password = String(req.body.password || '');
  rateLimit(`login:${req.ip}`, 15);
  rateLimit(`login-id:${login}`, 20);
  const user = q.one("SELECT * FROM users WHERE login = ? AND password_hash <> ''", login);
  const valid = verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !valid) throw new HttpError(401, 'Identifiant ou mot de passe incorrect.');
  if (user.disabled) throw new HttpError(403, 'Ce compte a été suspendu par un administrateur.');
  if (needsRehash(user.password_hash)) q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), user.id);
  createSession(res, user.id);
  res.json(mePayload(user.id));
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json(mePayload(req.user.id)));

// ---------------------------------------------------------------- mot de passe oublié (lien créé par un parent ou un administrateur)

export function createResetToken(userId, { byAdmin = false } = {}) {
  const token = randomToken(24);
  const expiresAt = now(48 * 3600_000);
  q.run('DELETE FROM reset_tokens WHERE user_id = ?', userId);
  q.run('INSERT INTO reset_tokens (token_hash, user_id, expires_at, admin_issued) VALUES (?, ?, ?, ?)', sha256(token), userId, expiresAt, byAdmin);
  return { token, path: `#/reset-password/${token}`, expiresAt };
}

function resetRow(req, token) {
  rateLimit(`reset:${req.ip}`, 30);
  // Les anciens liens n'ont pas de provenance vérifiable et sont traités comme des liens familiaux.
  const r = q.one(`SELECT r.user_id, u.name, u.login FROM reset_tokens r JOIN users u ON u.id = r.user_id
    WHERE r.token_hash = ? AND r.expires_at > ? AND u.disabled = 0 AND (u.role <> 'admin' OR r.admin_issued = 1)`, sha256(cleanText(token, 100)), now());
  if (!r) throw new HttpError(404, "Ce lien n'est plus valable. Demandes-en un nouveau.");
  return r;
}

router.get('/reset/:token', (req, res) => {
  const { name, login } = resetRow(req, req.params.token);
  res.json({ name, login });
});

router.post('/reset', (req, res) => {
  const userId = tx(() => {
    const r = resetRow(req, req.body.token);
    const password = checkNewPassword(req.body.password, { email: r.login, name: r.name });
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), r.user_id);
    // Lien à usage unique ; les sessions ouvertes avant (peut-être par quelqu'un d'autre) sont fermées.
    q.run('DELETE FROM reset_tokens WHERE user_id = ?', r.user_id);
    q.run('DELETE FROM sessions WHERE user_id = ?', r.user_id);
    return r.user_id;
  });
  createSession(res, userId);
  res.json(mePayload(userId));
});
