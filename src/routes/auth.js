import { Router } from 'express';
import crypto from 'node:crypto';
import { tx } from '../db/index.js';
import { config } from '../config.js';
import { hashPassword, verifyPassword, needsRehash, safeEqual } from '../lib/crypto.js';
import { createSession, destroySession, rateLimit, requireAuth } from '../lib/auth.js';
import { HttpError, cleanText } from '../lib/util.js';
import { checkNewPassword, EMAIL_RE } from '../lib/password.js';
import { getSetting } from '../services/settings.js';
import { createFamily, findInvite, acceptInvite } from '../services/families.js';
import { adminExists, hasAnyUser, findById, findByLogin, findPasswordUserByLogin, createUser, updatePasswordHash, mePayload, findResetToken, resetPasswordWithToken } from '../services/users.js';

export const router = Router();

// Haché factice : un identifiant inconnu coûte le même calcul qu'un vrai compte (pas d'énumération par le temps de réponse).
const DUMMY_HASH = hashPassword(crypto.randomBytes(16).toString('hex'));
const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{2,39}$/;

router.post('/register', (req, res) => {
  const code = cleanText(req.body.setupCode, 200);
  if (code) rateLimit(`setup:${req.ip}`, 8, 3600_000);
  const codeOk = !!config.setupCode && !!code && safeEqual(code, config.setupCode);
  if (code && config.setupCode && !codeOk) throw new HttpError(403, "Ce code d'installation n'est pas le bon.");
  const invite = req.body.invite ? findInvite(req.body.invite) : null;
  const child = !!invite?.learner_id;
  // Sans code configuré (installation locale), le tout premier compte devient administrateur.
  const admin = !child && !adminExists() && (codeOk || (!config.setupCode && !hasAnyUser()));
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
  if (findByLogin(login)) throw new HttpError(409, child ? 'Cet identifiant est déjà pris. Essaie avec un chiffre ou ton nom.' : 'Un compte existe déjà avec cette adresse.');
  const hash = hashPassword(password);
  const id = tx(() => {
    const rowId = createUser({ login, name, passwordHash: hash, role: admin ? 'admin' : 'user' });
    if (invite) acceptInvite(req.body.invite, findById(rowId));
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
  const user = findPasswordUserByLogin(login);
  const valid = verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !valid) throw new HttpError(401, 'Identifiant ou mot de passe incorrect.');
  if (user.disabled) throw new HttpError(403, 'Ce compte a été suspendu par un administrateur.');
  if (needsRehash(user.password_hash)) updatePasswordHash(user.id, hashPassword(password));
  createSession(res, user.id);
  res.json(mePayload(user.id));
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => res.json(mePayload(req.user.id)));

// ---------------------------------------------------------------- mot de passe oublié (lien créé par un parent ou un administrateur)

router.get('/reset/:token', (req, res) => {
  rateLimit(`reset:${req.ip}`, 30);
  const { name, login } = findResetToken(req.params.token);
  res.json({ name, login });
});

router.post('/reset', (req, res) => {
  rateLimit(`reset:${req.ip}`, 30);
  const userId = resetPasswordWithToken(req.body.token, (r) => checkNewPassword(req.body.password, { email: r.login, name: r.name }));
  createSession(res, userId);
  res.json(mePayload(userId));
});
