// Comptes utilisateurs, mots de passe, liens de réinitialisation et sessions.
import { q, tx, uuid, now } from '../db/index.js';
import { config } from '../config.js';
import { hashPassword, sha256, randomToken } from '../lib/crypto.js';
import { HttpError, cleanText } from '../lib/util.js';
import { getSetting } from './settings.js';
import { askTelemetry } from './telemetry.js';
import { enginesFor, familyUsage, usedToday } from './engines.js';

export const adminExists = () => !!q.one("SELECT 1 FROM users WHERE role = 'admin' AND disabled = 0");
export const hasAnyUser = () => !!q.one('SELECT 1 FROM users LIMIT 1');
export const findById = (id) => q.one('SELECT * FROM users WHERE id = ?', id);
export const findByLogin = (login) => q.one('SELECT * FROM users WHERE login = ?', login);
export const findPasswordUserByLogin = (login) => q.one("SELECT * FROM users WHERE login = ? AND password_hash <> ''", login);
export const findByUuid = (id) => q.one('SELECT * FROM users WHERE uuid = ?', String(id));

export const listUsers = () =>
  q
    .all("SELECT uuid, login, name, role, kind, family_id, sso_user, disabled, last_seen_at, password_hash <> '' AS has_password FROM users ORDER BY family_id, kind DESC, id")
    .map((u) => ({ id: u.uuid, login: u.login, name: u.name, role: u.role, kind: u.kind, family: u.family_id, portal: !!u.sso_user, disabled: !!u.disabled, hasPassword: !!u.has_password, lastSeenAt: u.last_seen_at }));

export function mePayload(userId) {
  const u = findById(userId);
  const parent = u.kind === 'parent';
  const engines = parent ? enginesFor(u) : { chain: [], reason: null };
  const quota = getSetting('dailyQuota');
  return {
    telemetryAsk: askTelemetry(u.role === 'admin'),
    user: { id: u.uuid, login: u.login, name: u.name, role: u.role, kind: u.kind, hasFamily: !!u.family_id, hasPassword: !!u.password_hash, sso: !!u.sso_user },
    portal: u.sso_user ? config.sso.portal || null : null,
    ai: { available: engines.chain.length > 0, instance: !!engines.instance, reason: engines.reason, month: parent && u.family_id ? familyUsage(u.family_id) : null, quota: engines.instance && u.role !== 'admin' && quota > 0 ? { limit: quota, used: usedToday(u.id) } : null },
  };
}

export function createUser({ login, name, passwordHash, role = 'user' }) {
  return q.run('INSERT INTO users (uuid, login, name, password_hash, role, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)', uuid(), login, name, passwordHash, role, now()).lastInsertRowid;
}

export const updateName = (userId, name) => q.run('UPDATE users SET name = ? WHERE id = ?', name, userId);

export const updatePasswordHash = (userId, hash) => q.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, userId);

export function changePassword(userId, nextPassword, after = () => {}) {
  const hash = hashPassword(nextPassword);
  tx(() => {
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, userId);
    q.run('DELETE FROM reset_tokens WHERE user_id = ?', userId);
    after();
  });
}

export function listSessions(userId, currentHash) {
  const rows = q.all('SELECT token_hash, device, last_used_at, created_at FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_used_at, created_at) DESC', userId);
  return rows.map((s) => ({ device: s.device || 'Navigateur', usedAt: s.last_used_at || s.created_at, here: s.token_hash === currentHash }));
}

export function updateUserAccess(target, { disabled, role }) {
  if (typeof disabled === 'boolean') {
    q.run('UPDATE users SET disabled = ? WHERE id = ?', disabled, target.id);
    if (disabled) q.run('DELETE FROM sessions WHERE user_id = ?', target.id);
  }
  if (['admin', 'user'].includes(role)) {
    if (target.kind !== 'parent') throw new HttpError(400, 'Un enfant ne peut pas être administrateur.');
    q.run('UPDATE users SET role = ? WHERE id = ?', role, target.id);
  }
}

export const hasOtherAdminIfShared = (user) => {
  if (user.role !== 'admin') return true;
  if (!q.one('SELECT COUNT(*) AS n FROM users WHERE family_id IS NOT ?', user.family_id).n) return true;
  return !!q.one("SELECT 1 FROM users WHERE role = 'admin' AND disabled = 0 AND id <> ?", user.id);
};

export function createResetToken(userId, { byAdmin = false } = {}) {
  const token = randomToken(24);
  const expiresAt = now(48 * 3600_000);
  q.run('DELETE FROM reset_tokens WHERE user_id = ?', userId);
  q.run('INSERT INTO reset_tokens (token_hash, user_id, expires_at, admin_issued) VALUES (?, ?, ?, ?)', sha256(token), userId, expiresAt, byAdmin);
  return { token, path: `#/reset-password/${token}`, expiresAt };
}

export function findResetToken(token) {
  // Les anciens liens n'ont pas de provenance vérifiable et sont traités comme des liens familiaux.
  const r = q.one(
    `SELECT r.user_id, u.name, u.login FROM reset_tokens r JOIN users u ON u.id = r.user_id
    WHERE r.token_hash = ? AND r.expires_at > ? AND u.disabled = 0 AND (u.role <> 'admin' OR r.admin_issued = 1)`,
    sha256(cleanText(token, 100)),
    now()
  );
  if (!r) throw new HttpError(404, "Ce lien n'est plus valable. Demandes-en un nouveau.");
  return r;
}

export function resetPasswordWithToken(token, checkPassword) {
  return tx(() => {
    const r = findResetToken(token);
    const password = checkPassword(r);
    q.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), r.user_id);
    // Lien à usage unique ; les sessions ouvertes avant (peut-être par quelqu'un d'autre) sont fermées.
    q.run('DELETE FROM reset_tokens WHERE user_id = ?', r.user_id);
    q.run('DELETE FROM sessions WHERE user_id = ?', r.user_id);
    return r.user_id;
  });
}

export const findResettableLearner = (memberUuid, familyId) =>
  q.one("SELECT id FROM users WHERE uuid = ? AND family_id = ? AND kind = 'learner' AND role <> 'admin' AND password_hash <> ''", memberUuid, familyId);
