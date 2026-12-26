// Le suivi d'un enfant : son programme, ses sorties, ses remarques, et ce qu'il faut travailler ensuite.
import { q, tx, uuid } from '../db/index.js';
import { HttpError, cleanText, cleanDate, cleanNumber, jsonParse } from '../lib/util.js';
import { programFor } from '../data/program.js';
import { COUNTRIES } from '../data/countries.js';

export const LEVELS = ['todo', 'rework', 'progress', 'acquired'];
export const LEVEL_LABELS = { todo: 'Pas encore vu', rework: 'À retravailler', progress: 'En progrès', acquired: 'Acquis' };
export const TAGS = { parking: 'parking', quartier: 'quartier calme', ville: 'ville', campagne: 'campagne', montagne: 'montagne', voie_rapide: 'voie rapide', nuit: 'nuit', pluie: 'pluie', brouillard: 'brouillard', neige: 'neige' };
const MAX_LESSONS = 600;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---------------------------------------------------------------- accès

/** L'enfant demandé, si cette personne a le droit de le voir. La modification est refusée avant, par requireParent. */
export function learnerFor(user, id) {
  const l = q.one('SELECT * FROM learners WHERE uuid = ?', String(id));
  const ok = l && (user.kind === 'parent' ? user.family_id && l.family_id === user.family_id : l.user_id === user.id);
  if (!ok) throw new HttpError(404, 'Suivi introuvable.');
  return l;
}

/** Une ligne (leçon, sortie, remarque) et son enfant, avec le même contrôle. */
function owned(table, user, id) {
  const row = q.one(`SELECT t.*, l.uuid AS learner_uuid FROM ${table} t JOIN learners l ON l.id = t.learner_id WHERE t.uuid = ? AND l.family_id = ?`, String(id), user.family_id);
  if (!row || user.kind !== 'parent') throw new HttpError(404, 'Introuvable : la page a peut-être changé entre-temps.');
  return row;
}
/** Une ligne visible par un membre de la famille (parent ou l'élève lui-même). */
function ownedByMember(table, user, id) {
  const row = q.one(
    user.kind === 'parent'
      ? `SELECT t.*, l.uuid AS learner_uuid FROM ${table} t JOIN learners l ON l.id = t.learner_id WHERE t.uuid = ? AND l.family_id = ?`
      : `SELECT t.*, l.uuid AS learner_uuid FROM ${table} t JOIN learners l ON l.id = t.learner_id WHERE t.uuid = ? AND l.user_id = ?`,
    String(id),
    user.kind === 'parent' ? user.family_id : user.id
  );
  if (!row) throw new HttpError(404, 'Introuvable : la page a peut-être changé entre-temps.');
  return row;
}
export const lessonFor = (user, id) => owned('lessons', user, id);
export const driveFor = (user, id) => owned('drives', user, id);
export const memberLessonFor = (user, id) => ownedByMember('lessons', user, id);
export const memberDriveFor = (user, id) => ownedByMember('drives', user, id);
export const remarkFor = (user, id) => ownedByMember('remarks', user, id);

// ---------------------------------------------------------------- lecture

const lessonRows = (learnerId) => q.all('SELECT l.*, p.uuid AS parent FROM lessons l LEFT JOIN lessons p ON p.id = l.parent_id WHERE l.learner_id = ? ORDER BY l.position, l.id', learnerId);

/** Leçons rangées dans l'ordre du programme, avec leur profondeur et leur étape. */
function ordered(rows) {
  const byParent = Map.groupBy(rows, (r) => r.parent_id);
  const out = [];
  const walk = (parentId, depth, stage) => {
    for (const r of byParent.get(parentId) || []) {
      const children = byParent.get(r.id) || [];
      const node = { row: r, depth, stage: stage ?? r.uuid, leaf: !children.length };
      out.push(node);
      walk(r.id, depth + 1, node.stage);
    }
  };
  walk(null, 0, null);
  return out;
}

/**
 * Ce qu'il faut travailler : les leçons choisies par un parent, les points à retravailler, puis la suite de
 * l'étape en cours. Une leçon n'apparaît que dans une seule de ces listes.
 * L'étape en cours est la première dont une leçon n'est pas acquise.
 */
export function focusOf(nodes) {
  const leaves = nodes.filter((n) => n.leaf);
  const stages = nodes.filter((n) => n.depth === 0);
  const open = (stage) => leaves.some((n) => n.stage === stage.row.uuid && n.row.level !== 'acquired');
  const current = stages.find(open) || null;
  const planned = leaves.filter((n) => n.row.planned).map((n) => n.row.uuid);
  const rework = leaves.filter((n) => n.row.level === 'rework' && !n.row.planned).map((n) => n.row.uuid);
  const here = current ? leaves.filter((n) => n.stage === current.row.uuid && !n.row.planned) : [];
  const next = [...here.filter((n) => n.row.level === 'progress'), ...here.filter((n) => n.row.level === 'todo')].slice(0, 3).map((n) => n.row.uuid);
  const i = stages.indexOf(current);
  return { stage: current?.row.uuid || null, number: i + 1, stages: stages.length, nextStage: (i >= 0 && stages.slice(i + 1).find(open)?.row.uuid) || null, planned, rework, next };
}

function statsOf(learnerId, nodes) {
  const leaves = nodes.filter((n) => n.leaf);
  const s = q.one('SELECT COUNT(*) AS drives, COALESCE(SUM(minutes), 0) AS minutes, ROUND(COALESCE(SUM(km), 0), 1) AS km FROM drives WHERE learner_id = ?', learnerId);
  return { ...s, lessons: leaves.length, acquired: leaves.filter((n) => n.row.level === 'acquired').length };
}

const profile = (l) => ({
  id: l.uuid,
  name: l.name,
  country: l.country,
  gearbox: l.gearbox,
  permitDate: l.permit_date,
  examDate: l.exam_date,
  targetKm: l.target_km,
  hasAccount: !!l.user_id,
});

export function summary(l) {
  const nodes = ordered(lessonRows(l.id));
  const focus = focusOf(nodes);
  const stage = nodes.find((n) => n.row.uuid === focus.stage)?.row.title || null;
  return { ...profile(l), stats: statsOf(l.id, nodes), focus: { number: focus.number, stages: focus.stages, stage, rework: nodes.filter((n) => n.leaf && n.row.level === 'rework').length }, lastDrive: q.one('SELECT MAX(happened_on) AS d FROM drives WHERE learner_id = ?', l.id).d };
}

export const learnersOf = (user) =>
  (user.kind === 'parent' ? q.all('SELECT * FROM learners WHERE family_id = ? ORDER BY id', user.family_id) : q.all('SELECT * FROM learners WHERE user_id = ?', user.id)).map(summary);

/** Tout le suivi d'un enfant, en une fois : l'interface peut ainsi le montrer sans réseau. */
export function detail(l) {
  const nodes = ordered(lessonRows(l.id));
  const authors = new Map(q.all('SELECT id, name FROM users WHERE family_id = ?', l.family_id).map((u) => [u.id, u.name]));
  const drives = q.all('SELECT * FROM drives WHERE learner_id = ? ORDER BY happened_on DESC, id DESC', l.id);
  const driveIds = new Map(drives.map((d) => [d.id, d.uuid]));
  const lessonIds = new Map(nodes.map((n) => [n.row.id, n.row.uuid]));
  return {
    learner: profile(l),
    country: { ...COUNTRIES[l.country], id: l.country },
    lessons: nodes.map(({ row: r, depth, stage, leaf }) => ({ id: r.uuid, parent: r.parent, depth, stage, leaf, title: r.title, goal: r.goal, how: r.how, exercise: r.exercise, watch: r.watch, level: r.level, planned: !!r.planned })),
    drives: drives.map((d) => ({ id: d.uuid, date: d.happened_on, minutes: d.minutes, km: d.km, tags: jsonParse(d.tags, []), note: d.note, author: authors.get(d.author_id) || null })),
    remarks: q
      .all('SELECT * FROM remarks WHERE learner_id = ? ORDER BY happened_on DESC, id DESC', l.id)
      .map((r) => ({ id: r.uuid, lesson: lessonIds.get(r.lesson_id) || null, drive: driveIds.get(r.drive_id) || null, title: r.title, level: r.level, text: r.text, date: r.happened_on, author: authors.get(r.author_id) || null, authorKind: r.author_kind })),
    advice: q
      .all('SELECT a.uuid, a.lesson_id, a.content, a.created_at FROM advice a WHERE a.learner_id = ? ORDER BY a.id DESC', l.id)
      .map((a) => ({ id: a.uuid, lesson: lessonIds.get(a.lesson_id) || null, ...jsonParse(a.content, {}), createdAt: a.created_at })),
    focus: focusOf(nodes),
    stats: statsOf(l.id, nodes),
  };
}

// ---------------------------------------------------------------- enfant

function learnerFields(body, old = {}) {
  const has = (k) => body[k] !== undefined;
  const name = has('name') ? cleanText(body.name, 40) : old.name;
  if (!name) throw new HttpError(400, 'Indique le prénom de l’enfant.');
  const country = has('country') ? String(body.country) : old.country || 'ch';
  if (!Object.hasOwn(COUNTRIES, country)) throw new HttpError(400, 'Choisis un pays dans la liste.');
  const gearbox = has('gearbox') ? body.gearbox : old.gearbox || 'manual';
  if (!['manual', 'auto'].includes(gearbox)) throw new HttpError(400, 'Choisis une boîte de vitesses.');
  return {
    name,
    country,
    gearbox,
    permit: has('permitDate') ? cleanDate(body.permitDate, 'La date du permis d’élève') : old.permit_date,
    exam: has('examDate') ? cleanDate(body.examDate, 'La date d’examen') : old.exam_date,
    target: has('targetKm') ? cleanNumber(body.targetKm, 0, 100_000, 0, 'L’objectif de kilomètres') : old.target_km,
  };
}

/** plan : 'builtin' (programme intégré), 'empty', ou l'identifiant d'un autre enfant dont on reprend le programme. */
export function createLearner(user, body) {
  if (q.one('SELECT COUNT(*) AS n FROM learners WHERE family_id = ?', user.family_id).n >= 12) throw new HttpError(400, 'Douze enfants au maximum.');
  const f = learnerFields(body);
  const source = body.plan && !['builtin', 'empty'].includes(body.plan) ? learnerFor(user, body.plan) : null;
  return tx(() => {
    const target = body.targetKm === undefined ? COUNTRIES[f.country].targetKm : f.target;
    const id = q.run('INSERT INTO learners (uuid, family_id, name, country, gearbox, permit_date, exam_date, target_km) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', uuid(), user.family_id, f.name, f.country, f.gearbox, f.permit, f.exam, target).lastInsertRowid;
    if (source) insertTree(id, null, asTree(source.id));
    else if (body.plan !== 'empty') insertTree(id, null, programFor(f));
    return q.one('SELECT * FROM learners WHERE id = ?', id);
  });
}

export function updateLearner(l, body) {
  const f = learnerFields(body, l);
  q.run('UPDATE learners SET name = ?, country = ?, gearbox = ?, permit_date = ?, exam_date = ?, target_km = ? WHERE id = ?', f.name, f.country, f.gearbox, f.permit, f.exam, f.target, l.id);
}

/** Supprime le suivi et le compte qui le consultait. */
export function deleteLearner(l) {
  tx(() => {
    q.run('DELETE FROM learners WHERE id = ?', l.id);
    if (l.user_id) q.run("DELETE FROM users WHERE id = ? AND kind = 'learner' AND role <> 'admin'", l.user_id);
  });
}

// ---------------------------------------------------------------- programme

const TEXT = { goal: 400, how: 2000, exercise: 1000, watch: 600 };
export function lessonFields(body, old = {}) {
  const title = body.title !== undefined ? cleanText(body.title, 100) : old.title;
  if (!title) throw new HttpError(400, 'Donne un titre à la leçon.');
  return { title, ...Object.fromEntries(Object.entries(TEXT).map(([k, max]) => [k, body[k] !== undefined ? cleanText(body[k], max) : old[k] || ''])) };
}

function asTree(learnerId, parentId = null) {
  return q.all('SELECT * FROM lessons WHERE learner_id = ? AND parent_id IS ? ORDER BY position, id', learnerId, parentId).map((r) => ({ ...r, lessons: asTree(learnerId, r.id) }));
}

const depthOf = (id) => {
  let depth = 0;
  for (let r = q.one('SELECT parent_id FROM lessons WHERE id = ?', id); r?.parent_id; r = q.one('SELECT parent_id FROM lessons WHERE id = ?', r.parent_id)) depth++;
  return depth;
};
const heightOf = (id) => Math.max(0, ...q.all('SELECT id FROM lessons WHERE parent_id = ?', id).map((c) => 1 + heightOf(c.id)));
const endOf = (learnerId, parentId) => q.one('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM lessons WHERE learner_id = ? AND parent_id IS ?', learnerId, parentId).p;

/** Ajoute un arbre de leçons à la fin de `parentId`. Trois niveaux au plus : ce qui dépasse est ignoré. */
export function insertTree(learnerId, parentId, nodes) {
  const start = parentId ? depthOf(parentId) + 1 : 0;
  let left = MAX_LESSONS - q.one('SELECT COUNT(*) AS n FROM lessons WHERE learner_id = ?', learnerId).n;
  const ids = [];
  const walk = (parent, list, depth) => {
    if (depth > 2) return;
    let position = endOf(learnerId, parent);
    for (const n of list) {
      if (left-- <= 0) throw new HttpError(400, `Un programme compte ${MAX_LESSONS} leçons au plus.`);
      if (!n || typeof n !== 'object' || Array.isArray(n)) throw new HttpError(400, 'Chaque leçon doit être un objet.');
      if (n.lessons !== undefined && !Array.isArray(n.lessons)) throw new HttpError(400, 'Les sous-leçons doivent être fournies dans une liste.');
      const f = lessonFields(n);
      const id = uuid();
      const row = q.run('INSERT INTO lessons (uuid, learner_id, parent_id, position, title, goal, how, exercise, watch) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', id, learnerId, parent, position++, f.title, f.goal, f.how, f.exercise, f.watch).lastInsertRowid;
      if (depth === start) ids.push(id);
      if (n.lessons?.length) walk(row, n.lessons, depth + 1);
    }
  };
  if (start > 2) throw new HttpError(400, 'Trois niveaux au maximum : étape, leçon, sous-leçon.');
  tx(() => walk(parentId, nodes, start));
  return ids;
}

export const replacePlan = (l, nodes) =>
  tx(() => {
    q.run('DELETE FROM lessons WHERE learner_id = ?', l.id);
    insertTree(l.id, null, nodes);
  });

export function addLesson(l, body) {
  const parent = body.parent ? q.one('SELECT id FROM lessons WHERE uuid = ? AND learner_id = ?', String(body.parent), l.id) : null;
  if (body.parent && !parent) throw new HttpError(404, 'La leçon parente a disparu.');
  return insertTree(l.id, parent?.id ?? null, [body])[0];
}

export function updateLesson(row, body) {
  const f = lessonFields(body, row);
  q.run('UPDATE lessons SET title = ?, goal = ?, how = ?, exercise = ?, watch = ? WHERE id = ?', f.title, f.goal, f.how, f.exercise, f.watch, row.id);
}

/** Garde une leçon pour la prochaine sortie, ou la retire du choix. */
export const planLesson = (row, on) => q.run('UPDATE lessons SET planned = ? WHERE id = ?', on === true, row.id);

export const deleteLesson = (row) => q.run('DELETE FROM lessons WHERE id = ?', row.id);

/** dir : 'up' ou 'down' parmi ses voisines ; ou parent : autre étape (null = devient une étape). */
export function moveLesson(row, { dir, parent }) {
  if (dir !== 'up' && dir !== 'down') {
    if (parent === undefined) throw new HttpError(400, 'Indique où déplacer la leçon.');
    const target = parent ? q.one('SELECT id FROM lessons WHERE uuid = ? AND learner_id = ?', String(parent), row.learner_id) : null;
    if (parent && !target) throw new HttpError(404, 'La destination a disparu.');
    for (let id = target?.id; id; id = q.one('SELECT parent_id FROM lessons WHERE id = ?', id).parent_id) if (id === row.id) throw new HttpError(400, 'Une leçon ne peut pas aller dans elle-même.');
    if ((target ? depthOf(target.id) + 1 : 0) + heightOf(row.id) > 2) throw new HttpError(400, 'Trois niveaux au maximum : étape, leçon, sous-leçon.');
    if ((target?.id ?? null) === row.parent_id) return;
    q.run('UPDATE lessons SET parent_id = ?, position = ? WHERE id = ?', target?.id, endOf(row.learner_id, target?.id ?? null), row.id);
    return;
  }
  tx(() => {
    const list = q.all('SELECT id FROM lessons WHERE learner_id = ? AND parent_id IS ? ORDER BY position, id', row.learner_id, row.parent_id).map((r) => r.id);
    const i = list.indexOf(row.id);
    const j = i + (dir === 'up' ? -1 : 1);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    list.forEach((id, p) => q.run('UPDATE lessons SET position = ? WHERE id = ?', p, id));
  });
}

// ---------------------------------------------------------------- remarques et sorties

/** Recalcule lessons.level après suppression en cascade d'une sortie (les clés étrangères ne déclenchent pas les triggers SQLite). */
function refreshLevel(lessonId) {
  if (!lessonId) return;
  const r = q.one("SELECT level FROM remarks WHERE lesson_id = ? AND level IS NOT NULL AND author_kind = 'parent' ORDER BY happened_on DESC, id DESC LIMIT 1", lessonId);
  q.run('UPDATE lessons SET level = ? WHERE id = ?', r?.level || 'todo', lessonId);
}

const today = () => new Date().toISOString().slice(0, 10);
/** Une date passée ou du jour ; un jour d'avance est toléré pour les fuseaux horaires. */
function pastDate(v) {
  const d = cleanDate(v) || today();
  if (d > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) throw new HttpError(400, 'La date est dans le futur.');
  return d;
}

function remarkFields(body) {
  const level = body.level == null || body.level === '' ? null : String(body.level);
  if (level && !LEVELS.includes(level)) throw new HttpError(400, 'Niveau inconnu.');
  return { level, text: cleanText(body.text, 2000) };
}

export function addRemark(user, lesson, body, { driveId = null, date = pastDate(body.date) } = {}) {
  const { level, text } = remarkFields(body);
  if (!level && !text) throw new HttpError(400, 'Écris une remarque ou choisis un niveau.');
  q.run(
    'INSERT INTO remarks (uuid, learner_id, lesson_id, drive_id, author_id, author_kind, title, level, text, happened_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    uuid(),
    lesson.learner_id,
    lesson.id,
    driveId,
    user.id,
    user.kind,
    lesson.title,
    level,
    text,
    date
  );
}

export function addDriveRemark(user, drive, body) {
  const text = cleanText(body.text, 2000);
  if (!text) throw new HttpError(400, 'Écris un commentaire.');
  q.run(
    'INSERT INTO remarks (uuid, learner_id, lesson_id, drive_id, author_id, author_kind, title, level, text, happened_on) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, ?, ?)',
    uuid(),
    drive.learner_id,
    drive.id,
    user.id,
    user.kind,
    '',
    text,
    drive.happened_on
  );
}

export function updateRemark(user, row, body) {
  if (user.kind === 'learner' && (row.author_kind !== 'learner' || row.author_id !== user.id)) {
    throw new HttpError(403, 'Tu ne peux modifier que tes propres commentaires.');
  }
  if (user.kind === 'parent' && row.author_kind === 'learner') {
    throw new HttpError(403, 'Seul l’élève peut modifier son commentaire.');
  }
  const f = remarkFields({ level: row.lesson_id ? row.level : null, text: row.text, ...body, ...(row.lesson_id ? {} : { level: null }) });
  if (!f.level && !f.text) throw new HttpError(400, row.lesson_id ? 'Écris une remarque ou choisis un niveau.' : 'Écris un commentaire.');
  q.run('UPDATE remarks SET level = ?, text = ? WHERE id = ?', f.level, f.text, row.id);
}

export function deleteRemark(user, row) {
  if (user.kind === 'learner' && (row.author_kind !== 'learner' || row.author_id !== user.id)) {
    throw new HttpError(403, 'Tu ne peux supprimer que tes propres commentaires.');
  }
  q.run('DELETE FROM remarks WHERE id = ?', row.id);
}

function driveFields(body, old = {}) {
  const has = (k) => body[k] !== undefined;
  return {
    date: has('date') ? pastDate(body.date) : old.happened_on || today(),
    minutes: has('minutes') ? cleanNumber(body.minutes, 0, 1440, 0, 'La durée en minutes') : old.minutes,
    km: has('km') ? cleanNumber(body.km, 0, 2000, 1, 'La distance en kilomètres') : old.km,
    tags: has('tags') ? JSON.stringify(Object.keys(TAGS).filter((t) => Array.isArray(body.tags) && body.tags.includes(t))) : old.tags || '[]',
    note: has('note') ? cleanText(body.note, 3000) : old.note || '',
  };
}

/** Enregistre une sortie et ses remarques. Renvoyée deux fois (réseau coupé), elle n'est notée qu'une fois. */
export function addDrive(user, l, body) {
  const id = UUID_RE.test(body.id) ? body.id : uuid();
  const known = q.one('SELECT learner_id FROM drives WHERE uuid = ?', id);
  if (known) {
    if (known.learner_id !== l.id) throw new HttpError(409, 'Cette sortie existe déjà.');
    return id;
  }
  const f = driveFields(body);
  const items = (Array.isArray(body.remarks) ? body.remarks : []).slice(0, 100);
  return tx(() => {
    const driveId = q.run('INSERT INTO drives (uuid, learner_id, author_id, happened_on, minutes, km, tags, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, l.id, user.id, f.date, f.minutes, f.km, f.tags, f.note).lastInsertRowid;
    for (const it of items) {
      const lesson = q.one('SELECT * FROM lessons WHERE uuid = ? AND learner_id = ?', String(it?.lesson), l.id);
      // Leçon supprimée pendant la sortie : on garde le reste.
      if (!lesson || (!it.level && !cleanText(it.text))) continue;
      addRemark(user, lesson, it, { driveId, date: f.date });
      planLesson(lesson, false);
    }
    // Le déroulé préparé par l'IA valait pour cette sortie, sauf si on note après coup une sortie plus ancienne que lui.
    q.run('DELETE FROM advice WHERE learner_id = ? AND lesson_id IS NULL AND date(created_at) <= ?', l.id, f.date);
    return id;
  });
}

export function updateDrive(row, body) {
  const f = driveFields(body, row);
  tx(() => {
    q.run('UPDATE drives SET happened_on = ?, minutes = ?, km = ?, tags = ?, note = ? WHERE id = ?', f.date, f.minutes, f.km, f.tags, f.note, row.id);
    if (f.date === row.happened_on) return;
    q.run('UPDATE remarks SET happened_on = ? WHERE drive_id = ?', f.date, row.id);
  });
}

export function deleteDrive(row) {
  tx(() => {
    const touched = q.all('SELECT DISTINCT lesson_id FROM remarks WHERE drive_id = ?', row.id);
    q.run('DELETE FROM drives WHERE id = ?', row.id);
    touched.forEach((r) => refreshLevel(r.lesson_id));
  });
}

// ---------------------------------------------------------------- export, import de programme et conseils

const csvCell = (v) => {
  const s = String(v ?? '');
  // Une cellule qui commence par = + - @ serait lue comme une formule par un tableur.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** Carnet de route au format CSV pour un tableur. */
export function drivesCsv(l) {
  const { drives, remarks } = detail(l);
  const rows = drives.toReversed().map((d) => [
    d.date,
    d.minutes,
    String(d.km ?? '').replace('.', ','),
    d.tags.map((t) => TAGS[t]).join(', '),
    d.author,
    d.note,
    remarks
      .filter((r) => r.drive === d.id)
      .map((r) => `${r.title || 'Commentaire'}${r.authorKind === 'learner' ? ' (élève)' : ''}${r.text ? ` : ${r.text}` : ''}`)
      .join(' | '),
  ]);
  return '\ufeff' + [['Date', 'Minutes', 'Kilomètres', 'Conditions', 'Accompagnateur', 'Bilan', 'Leçons'], ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}

/** Valide et normalise un arbre de programme reçu du client ou de l'IA. */
export function sanitizePlanTree(stages) {
  const safe = (list) => (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object').map((x) => ({ ...lessonFields(x), lessons: safe(x.lessons) }));
  return safe(stages);
}

/** Ajoute plusieurs leçons proposées par l'IA, chacune à sa place. */
export function addLessonsBatch(l, rawLessons) {
  const items = (Array.isArray(rawLessons) ? rawLessons : []).filter((x) => x && typeof x === 'object').slice(0, 30);
  tx(() => items.forEach((x) => addLesson(l, x)));
}

/** Supprime un conseil IA appartenant à la famille et renvoie l'identifiant de l'élève. */
export function deleteAdvice(user, adviceUuid) {
  const row = q.one('SELECT a.id, l.uuid FROM advice a JOIN learners l ON l.id = a.learner_id WHERE a.uuid = ? AND l.family_id = ?', adviceUuid, user.family_id);
  if (!row) throw new HttpError(404, 'Conseils introuvables.');
  q.run('DELETE FROM advice WHERE id = ?', row.id);
  return row.uuid;
}
