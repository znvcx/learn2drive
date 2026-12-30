// La famille : ses membres, ses invitations.
import { q, tx, now } from '../db/index.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { HttpError, cleanText } from '../lib/util.js';

const INVITE_DAYS = 7;

export function createFamily(userId) {
  return tx(() => {
    const id = q.run('INSERT INTO families DEFAULT VALUES').lastInsertRowid;
    q.run("UPDATE users SET family_id = ?, kind = 'parent' WHERE id = ?", id, userId);
    return id;
  });
}

export const members = (familyId) =>
  q
    .all('SELECT u.uuid, u.name, u.login, u.kind, u.sso_user, u.last_seen_at, l.uuid AS learner FROM users u LEFT JOIN learners l ON l.user_id = u.id WHERE u.family_id = ? ORDER BY u.kind DESC, u.id', familyId)
    .map((u) => ({ id: u.uuid, name: u.name, login: u.login, kind: u.kind, portal: !!u.sso_user, learner: u.learner, lastSeenAt: u.last_seen_at }));

/** Lien d'invitation : pour un autre parent, ou pour l'enfant indiqué. Un nouveau lien pour le même enfant remplace le précédent. */
export function createInvite(user, learnerUuid) {
  let learner = null;
  if (learnerUuid) {
    learner = q.one('SELECT * FROM learners WHERE uuid = ? AND family_id = ?', String(learnerUuid), user.family_id);
    if (!learner) throw new HttpError(404, 'Enfant introuvable.');
    if (learner.user_id) throw new HttpError(400, `${learner.name} a déjà un accès.`);
    q.run('DELETE FROM invites WHERE learner_id = ?', learner.id);
  }
  const token = randomToken(18);
  const expiresAt = now(INVITE_DAYS * 24 * 3600_000);
  q.run('INSERT INTO invites (token_hash, family_id, learner_id, author_id, expires_at) VALUES (?, ?, ?, ?, ?)', sha256(token), user.family_id, learner?.id, user.id, expiresAt);
  return { path: `#/invite/${token}`, expiresAt, days: INVITE_DAYS };
}

export function findInvite(token) {
  const i = q.one(
    `SELECT i.*, u.name AS author_name, l.name AS learner_name, l.user_id AS learner_user FROM invites i
     LEFT JOIN users u ON u.id = i.author_id LEFT JOIN learners l ON l.id = i.learner_id
     WHERE i.token_hash = ? AND i.expires_at > ?`,
    sha256(cleanText(token, 100)),
    now()
  );
  if (!i || i.learner_user) throw new HttpError(404, "Cette invitation n'est plus valable. Demande un nouveau lien.");
  return i;
}

/** Fait entrer un compte dans la famille qui invite. L'invitation ne sert qu'une fois. */
export function acceptInvite(token, user) {
  const i = findInvite(token);
  if (i.learner_id && user.role === 'admin') throw new HttpError(403, 'Un compte administrateur ne peut pas accepter une invitation enfant.');
  if (user.family_id === i.family_id) throw new HttpError(400, 'Tu fais déjà partie de cette famille. Ce lien est pour quelqu’un d’autre.');
  const old = user.family_id;
  if (old) {
    const empty = q.one('SELECT COUNT(*) AS n FROM users WHERE family_id = ?', old).n === 1 && !q.one('SELECT 1 FROM learners WHERE family_id = ?', old);
    if (!empty) throw new HttpError(400, 'Ce compte appartient déjà à une autre famille.');
  }
  tx(() => {
    q.run('UPDATE users SET family_id = ?, kind = ? WHERE id = ?', i.family_id, i.learner_id ? 'learner' : 'parent', user.id);
    if (i.learner_id) q.run('UPDATE learners SET user_id = ? WHERE id = ?', user.id, i.learner_id);
    q.run('DELETE FROM invites WHERE token_hash = ?', i.token_hash);
    if (old) q.run('DELETE FROM families WHERE id = ?', old);
  });
}

/** Retire l'accès d'un membre. Le suivi de l'enfant reste, seul son compte disparaît. */
export function removeMember(user, memberUuid) {
  const m = q.one('SELECT * FROM users WHERE uuid = ? AND family_id = ?', String(memberUuid), user.family_id);
  if (!m) throw new HttpError(404, 'Personne introuvable.');
  if (m.id === user.id) throw new HttpError(400, 'Pour partir, supprime ton compte dans les réglages.');
  if (m.kind === 'learner' && m.role !== 'admin') q.run('DELETE FROM users WHERE id = ?', m.id);
  else {
    tx(() => {
      q.run('UPDATE learners SET user_id = NULL WHERE user_id = ?', m.id);
      q.run("UPDATE users SET family_id = NULL, kind = 'parent' WHERE id = ?", m.id);
      // Les liens déjà en main de la personne retirée ne doivent pas lui rouvrir la porte.
      q.run('DELETE FROM invites WHERE author_id = ?', m.id);
      if (m.kind === 'parent') q.run("DELETE FROM reset_tokens WHERE admin_issued = 0 AND user_id IN (SELECT id FROM users WHERE family_id = ? AND kind = 'learner')", user.family_id);
    });
  }
}

/** Supprime un compte ; la famille part avec son dernier parent, comptes des enfants compris. */
export function deleteUser(userId) {
  tx(() => {
    const u = q.one('SELECT * FROM users WHERE id = ?', userId);
    q.run('DELETE FROM users WHERE id = ?', userId);
    if (!u.family_id || q.one("SELECT 1 FROM users WHERE family_id = ? AND kind = 'parent'", u.family_id)) return;
    q.run("DELETE FROM users WHERE family_id = ? AND role <> 'admin'", u.family_id);
    q.run('DELETE FROM families WHERE id = ?', u.family_id);
  });
}
