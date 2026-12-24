// La famille et le suivi de chaque enfant. Lecture pour tous ses membres, modification pour les parents seulement.
import { Router } from 'express';
import { q, tx } from '../db/index.js';
import { HttpError, cleanText } from '../lib/util.js';
import { rateLimit, requireParent } from '../lib/auth.js';
import { createFamily, members, createInvite, removeMember } from '../services/families.js';
import * as L from '../services/learners.js';
import * as ai from '../services/ai.js';
import { programFor } from '../data/program.js';
import { createResetToken, mePayload } from './auth.js';

export const router = Router();

// ---------------------------------------------------------------- lecture

router.get('/home', (req, res) => {
  if (!req.user.family_id) return res.json({ learners: [], members: [] });
  res.json({ learners: L.learnersOf(req.user), members: req.user.kind === 'parent' ? members(req.user.family_id) : [] });
});
router.get('/learners/:id', (req, res) => res.json(L.detail(L.learnerFor(req.user, req.params.id))));

const cell = (v) => {
  const s = String(v ?? '');
  // Une cellule qui commence par = + - @ serait lue comme une formule par un tableur.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};
/** Carnet de route pour un tableur. */
router.get('/learners/:id/drives.csv', (req, res) => {
  const { drives, remarks } = L.detail(L.learnerFor(req.user, req.params.id));
  const rows = drives.toReversed().map((d) => [
    d.date,
    d.minutes,
    String(d.km ?? '').replace('.', ','),
    d.tags.map((t) => L.TAGS[t]).join(', '),
    d.author,
    d.note,
    remarks
      .filter((r) => r.drive === d.id)
      .map((r) => `${r.title || 'Commentaire'}${r.authorKind === 'learner' ? ' (élève)' : ''}${r.text ? ` : ${r.text}` : ''}`)
      .join(' | '),
  ]);
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="carnet-de-conduite.csv"' });
  res.send('\ufeff' + [['Date', 'Minutes', 'Kilomètres', 'Conditions', 'Accompagnateur', 'Bilan', 'Leçons'], ...rows].map((r) => r.map(cell).join(';')).join('\r\n'));
});

// ---------------------------------------------------------------- remarques (parent ou élève)

const sendMember = (req, res, uuid, extra) => res.json({ ...L.detail(L.learnerFor(req.user, uuid)), ...extra });

router.post('/lessons/:id/remarks', (req, res) => {
  const row = L.memberLessonFor(req.user, req.params.id);
  L.addRemark(req.user, row, req.body);
  sendMember(req, res, row.learner_uuid);
});
router.post('/drives/:id/remarks', (req, res) => {
  const row = L.memberDriveFor(req.user, req.params.id);
  L.addDriveRemark(req.user, row, req.body);
  sendMember(req, res, row.learner_uuid);
});
router.patch('/remarks/:id', (req, res) => {
  const row = L.remarkFor(req.user, req.params.id);
  L.updateRemark(req.user, row, req.body);
  sendMember(req, res, row.learner_uuid);
});
router.delete('/remarks/:id', (req, res) => {
  const row = L.remarkFor(req.user, req.params.id);
  L.deleteRemark(req.user, row);
  sendMember(req, res, row.learner_uuid);
});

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
  const m = q.one("SELECT id FROM users WHERE uuid = ? AND family_id = ? AND kind = 'learner' AND role <> 'admin' AND password_hash <> ''", req.params.id, req.user.family_id);
  if (!m) throw new HttpError(404, 'Compte introuvable.');
  res.json(createResetToken(m.id));
});

const learner = (req) => L.learnerFor(req.user, req.params.id);
/** Après chaque changement, le suivi complet : l'écran se met à jour sans autre appel. */
const send = (req, res, learnerUuid, extra = {}) => res.json({ ...L.detail(L.learnerFor(req.user, learnerUuid)), ...extra });

router.post('/learners', (req, res) => {
  const l = L.createLearner(req.user, req.body);
  res.status(201).json(L.detail(l));
});
router.patch('/learners/:id', (req, res) => {
  L.updateLearner(learner(req), req.body);
  send(req, res, req.params.id);
});
router.delete('/learners/:id', (req, res) => {
  L.deleteLearner(learner(req));
  res.json({ ok: true });
});

/** Adopte un programme : celui de l'IA (stages), ou le programme intégré. mode : 'replace' ou 'append'. */
router.post('/learners/:id/plan', (req, res) => {
  const l = learner(req);
  const stages = req.body.builtin === true ? programFor(l) : req.body.stages;
  const safe = (list) => (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object').map((x) => ({ ...L.lessonFields(x), lessons: safe(x.lessons) }));
  const tree = safe(stages);
  if (!tree.length) throw new HttpError(400, 'Ce programme est vide.');
  if (req.body.mode === 'append') L.insertTree(l.id, null, tree);
  else L.replacePlan(l, tree);
  send(req, res, l.uuid);
});

/** Ajoute plusieurs leçons proposées par l'IA, chacune à sa place. */
router.post('/learners/:id/lessons/batch', (req, res) => {
  const l = learner(req);
  const items = (Array.isArray(req.body.lessons) ? req.body.lessons : []).filter((x) => x && typeof x === 'object').slice(0, 30);
  tx(() => items.forEach((x) => L.addLesson(l, x)));
  send(req, res, l.uuid);
});
router.post('/learners/:id/lessons', (req, res) => {
  const l = learner(req);
  const created = L.addLesson(l, req.body);
  send(req, res, l.uuid, { created });
});
router.patch('/lessons/:id', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.updateLesson(row, req.body);
  send(req, res, row.learner_uuid);
});
router.delete('/lessons/:id', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.deleteLesson(row);
  send(req, res, row.learner_uuid);
});
router.post('/lessons/:id/move', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.moveLesson(row, req.body);
  send(req, res, row.learner_uuid);
});

router.post('/lessons/:id/plan', (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  L.planLesson(row, req.body.on);
  send(req, res, row.learner_uuid);
});

router.post('/learners/:id/drives', (req, res) => {
  const l = learner(req);
  const created = L.addDrive(req.user, l, req.body);
  send(req, res, l.uuid, { created });
});
router.patch('/drives/:id', (req, res) => {
  const row = L.driveFor(req.user, req.params.id);
  L.updateDrive(row, req.body);
  send(req, res, row.learner_uuid);
});
router.delete('/drives/:id', (req, res) => {
  const row = L.driveFor(req.user, req.params.id);
  L.deleteDrive(row);
  send(req, res, row.learner_uuid);
});

// ---------------------------------------------------------------- IA

const aiLimit = (req, _res, next) => {
  rateLimit(`ai:${req.user.id}`, 40, 3600_000, 'Beaucoup de demandes à l’IA en peu de temps. Réessaie dans un moment.');
  req.body.wish = cleanText(req.body.wish, 1500);
  next();
};
router.post('/learners/:id/ai/plan', aiLimit, async (req, res) => res.json(await ai.proposePlan(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/improve', aiLimit, async (req, res) => res.json(await ai.improvePlan(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/outing', aiLimit, async (req, res) => {
  send(req, res, req.params.id, await ai.prepareDrive(req.user, learner(req), req.body));
});
router.post('/learners/:id/ai/debrief', aiLimit, async (req, res) => res.json(await ai.readDebrief(req.user, learner(req), req.body)));
router.post('/learners/:id/ai/ask', aiLimit, async (req, res) => res.json(await ai.answer(req.user, learner(req), req.body)));
router.post('/lessons/:id/ai/detail', aiLimit, async (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  res.json(await ai.detailLesson(req.user, L.learnerFor(req.user, row.learner_uuid), row));
});
router.post('/lessons/:id/ai/advice', aiLimit, async (req, res) => {
  const row = L.lessonFor(req.user, req.params.id);
  send(req, res, row.learner_uuid, await ai.adviseLesson(req.user, L.learnerFor(req.user, row.learner_uuid), row));
});
router.delete('/advice/:id', (req, res) => {
  const row = q.one('SELECT a.id, l.uuid FROM advice a JOIN learners l ON l.id = a.learner_id WHERE a.uuid = ? AND l.family_id = ?', req.params.id, req.user.family_id);
  if (!row) throw new HttpError(404, 'Conseils introuvables.');
  q.run('DELETE FROM advice WHERE id = ?', row.id);
  send(req, res, row.uuid);
});
