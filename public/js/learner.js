// Morceaux communs aux pages du suivi : lignes de leçon, remarques, formulaires, propositions de l'IA.
import { api } from './api.js';
import { state, setDetail, isParent } from './state.js';
import { esc, icon, $, $$, busy, confirmBox, day, dialog, glyph, plural, steps, toast, LEVELS, levelPicker } from './ui.js';

export const refresh = () => window.dispatchEvent(new CustomEvent('l2d:refresh'));
/** Applique un suivi renvoyé par le serveur et redessine la page. */
export const apply = (d) => {
  setDetail(d);
  refresh();
};

export const lessonHref = (d, id) => `#/l/${d.learner.id}/lesson/${id}`;
export const find = (d, id) => d.lessons.find((l) => l.id === id);
export const childrenOf = (d, id) => d.lessons.filter((l) => l.parent === id);
export const leavesOf = (d, stage) => d.lessons.filter((l) => l.stage === stage && l.leaf);
/** Ce qu'on travaille à la prochaine sortie : le panneau de l'accueil et la page de sortie montrent la même liste. */
export const nextItems = ({ focus: f }) => [...f.planned, ...f.rework.slice(0, 4), ...f.next].slice(0, Math.max(5, f.planned.length));
/** Prévient quand l'IA n'a pas été rappelée. Renvoie vrai dans ce cas. */
export const same = (r) => {
  if (r.reused) toast('Rien de nouveau depuis la dernière fois : c’est la même réponse, sans nouvel appel payant.', { ms: 6500 });
  return !!r.reused;
};
/** Choisit une leçon pour la prochaine sortie, ou la retire. */
export const planLesson = (l, on) => api.post(`/lessons/${l.id}/plan`, { on });
export const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('’', "'");
export const lastRemark = (d, id) => d.remarks.find((r) => r.lesson === id && r.text);
/** « Tu » pour l'enfant, son prénom pour le parent. */
export const isMe = () => !isParent();

export function remarksList(list, { d, titled = true, dated = true, tools = true } = {}) {
  const parent = isParent();
  return `<ul class="remarks">${list
    .map((r) => {
      const byLearner = r.authorKind === 'learner';
      const label = r.title || 'Commentaire de sortie';
      const who = byLearner ? `${r.author ? `${esc(r.author)} ` : ''}(élève)` : r.author ? esc(r.author) : '';
      const meta = [dated ? esc(day(r.date)) : '', who ? (dated ? `par ${who}` : `Par ${who}`) : ''].filter(Boolean).join(', ');
      const action = !tools
        ? ''
        : parent
          ? byLearner
            ? `<button type="button" class="icon-btn" data-del-remark aria-label="Supprimer le commentaire de l’élève">${icon('trash')}</button>`
            : `<button type="button" class="icon-btn" data-edit-remark aria-label="Modifier la remarque sur ${esc(label)}">${icon('pencil')}</button>`
          : byLearner
            ? `<button type="button" class="icon-btn" data-edit-remark aria-label="Modifier ton commentaire">${icon('pencil')}</button>`
            : '';
      return `<li data-remark="${esc(r.id)}"><span>${r.level ? glyph(r.level) : ''}</span><div>
      ${titled ? (r.lesson ? `<a href="${lessonHref(d, r.lesson)}"><b>${esc(r.title)}</b></a>` : `<b>${esc(label)}</b>`) : ''}
      ${!titled && r.level ? `<b>${byLearner ? `Ressenti : ${LEVELS[r.level].label}` : LEVELS[r.level].label}</b>` : ''}
      ${r.text ? `<p class="txt">${esc(r.text)}</p>` : ''}
      ${meta ? `<p class="meta">${meta}</p>` : ''}</div>
      ${action ? `<span class="tools">${action}</span>` : ''}</li>`;
    })
    .join('')}</ul>`;
}

/** Les actions sur les remarques affichées dans `root` : modifier ou supprimer. */
export function wireRemarks(root, d) {
  root.addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-del-remark]');
    if (delBtn) {
      const li = delBtn.closest('[data-remark]');
      const r = li && d.remarks.find((x) => x.id === li.dataset.remark);
      if (!r) return;
      if (await confirmBox('Supprimer ce commentaire de l’élève ?', 'Supprimer')) busy(delBtn, async () => apply(await api.del(`/remarks/${r.id}`)));
      return;
    }
    const li = e.target.closest('[data-edit-remark]')?.closest('[data-remark]');
    const r = li && d.remarks.find((x) => x.id === li.dataset.remark);
    if (!r) return;
    const byLearner = r.authorKind === 'learner';
    const hasLevel = !!r.lesson && (r.level || find(d, r.lesson)?.leaf);
    const title = byLearner ? 'Modifier le commentaire' : 'Modifier la remarque';
    const box = dialog(
      `<h2 class="h2">${title}</h2><p class="muted">${esc(r.title || 'Sortie')}, ${esc(day(r.date))}</p><form class="stack">${hasLevel ? levelPicker('level', r.level) : ''}<label class="field"><span>${byLearner ? 'Commentaire' : 'Remarque'}</span><textarea name="text" maxlength="2000">${esc(r.text)}</textarea></label><div class="spread"><button class="btn btn-main">Enregistrer</button><button type="button" class="btn btn-ghost danger" data-del>${icon('trash')}Supprimer</button></div></form>`,
      title,
      { keep: true }
    );
    const save = (btn, send) =>
      busy(btn, async () => {
        const next = await send();
        box.close();
        apply(next);
      });
    $('form', box).addEventListener('submit', (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.currentTarget);
      save($('.btn-main', box), () => api.patch(`/remarks/${r.id}`, { text: f.get('text'), ...(hasLevel ? { level: f.get('level') } : {}) }));
    });
    $('[data-del]', box).addEventListener('click', async (ev) => {
      const b = ev.currentTarget;
      const msg = byLearner ? 'Supprimer ce commentaire ?' : 'Supprimer cette remarque ? Le niveau de la leçon revient à la remarque précédente.';
      if (await confirmBox(msg, 'Supprimer')) save(b, () => api.del(`/remarks/${r.id}`));
    });
  });
}

/** Contenu d'une fiche de leçon. */
export const lessonBody = (l) =>
  [
    ['Objectif', l.goal && `<p>${esc(l.goal).replaceAll('\n', '<br>')}</p>`],
    ['À montrer et à dire', l.how && steps(l.how)],
    ['Exercice', l.exercise && `<p>${esc(l.exercise)}</p>`],
    ['À surveiller', l.watch && `<p>${esc(l.watch)}</p>`],
  ]
    .filter(([, html]) => html)
    .map(([h, html]) => `<section class="prose"><h2 class="h3">${h}</h2>${html}</section>`)
    .join('');

/** Formulaire d'une leçon : nouvelle (parent donné) ou existante. */
export function lessonForm(d, { lesson = null, parent = null } = {}) {
  const l = lesson || { title: '', goal: '', how: '', exercise: '', watch: '' };
  const stage = !lesson && !parent;
  const title = lesson ? 'Modifier la leçon' : stage ? 'Nouvelle étape' : parent.depth ? 'Nouvelle sous-leçon' : 'Nouvelle leçon';
  // Où la ranger : partout sauf en elle-même ; le serveur refuse au-delà de trois niveaux.
  const inside = new Set(lesson ? [lesson.id] : []);
  for (const x of d.lessons) if (inside.has(x.parent)) inside.add(x.id);
  const places = d.lessons.filter((x) => x.depth < 2 && !inside.has(x.id));
  const area = (name, label, help, max) => `<label class="field"><span>${label}</span><textarea name="${name}" maxlength="${max}" rows="2">${esc(l[name])}</textarea>${help ? `<small>${help}</small>` : ''}</label>`;
  const box = dialog(
    `<h2 class="h2">${title}</h2>${parent ? `<p class="muted">Dans « ${esc(parent.title)} ».</p>` : ''}
    <form class="stack">
      <label class="field"><span>Titre</span><input name="title" maxlength="100" required value="${esc(l.title)}"></label>
      ${area('goal', 'Objectif', 'Ce que l’élève sait faire quand c’est acquis.', 400)}
      <details ${lesson && (l.how || l.exercise || l.watch) ? 'open' : ''}><summary class="link">Détailler la fiche</summary><div class="stack" style="margin-top:1rem">
        ${area('how', 'À montrer et à dire', 'Une étape par ligne.', 2000)}${area('exercise', 'Exercice', '', 1000)}${area('watch', 'À surveiller', '', 600)}</div></details>
      ${lesson ? `<label class="field"><span>Rangée dans</span><select name="parent"><option value="">Le programme (c’est une étape)</option>${places.map((x) => `<option value="${esc(x.id)}" ${x.id === lesson.parent ? 'selected' : ''}>${'\u2003'.repeat(x.depth)}${esc(x.title)}</option>`).join('')}</select></label>` : ''}
      <button class="btn btn-main">${lesson ? 'Enregistrer' : 'Ajouter'}</button>
    </form>`,
    title,
    { keep: true }
  );
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    const to = f.parent;
    delete f.parent;
    busy($('.btn-main', box), async () => {
      let next = lesson ? await api.patch(`/lessons/${lesson.id}`, f) : await api.post(`/learners/${d.learner.id}/lessons`, { ...f, parent: parent?.id });
      if (lesson && (to || null) !== lesson.parent) next = await api.post(`/lessons/${lesson.id}/move`, { parent: to || null });
      box.close();
      apply(next);
      toast(lesson ? 'Leçon enregistrée.' : 'Ajoutée au programme.');
    });
  });
}

export async function removeLesson(d, l, then = refresh) {
  const n = d.lessons.filter((x) => x.parent === l.id).length;
  if (!(await confirmBox(`Supprimer « ${l.title} »${n ? ' et tout ce qu’elle contient' : ''} ? Les remarques déjà écrites restent dans le carnet.`, 'Supprimer'))) return;
  await busy(null, async () => {
    setDetail(await api.del(`/lessons/${l.id}`));
    then();
  });
}

// ---------------------------------------------------------------- IA

const WHY = { none: 'Pour que l’IA t’aide, ajoute une clé (Claude, ChatGPT, Gemini…) dans les réglages.', quota: 'Tu as utilisé toutes tes demandes à l’IA pour aujourd’hui.', budget: 'Le budget d’IA du mois est atteint sur cette instance.' };
/** Vrai si l'IA est prête ; sinon, explique comment l'activer. */
export function aiReady() {
  if (state.me.ai.available) return true;
  dialog(`<h2 class="h2">Activer l’assistance par IA</h2><p>${WHY[state.me.ai.reason] || WHY.none}</p><p class="muted">Tout le reste de l’application fonctionne sans.</p><a class="btn btn-main" href="#/account" data-close>Ouvrir les réglages</a>`, 'Activer l’assistance par IA');
  return false;
}
export const WAIT = 'L’IA réfléchit. Cela peut prendre une minute.';

export const adviceBox = (a, title) => `<section class="advice" data-advice="${esc(a.id)}">
  <div class="spread"><h2 class="h2">${title}</h2>${isParent() ? `<button type="button" class="icon-btn" data-del-advice aria-label="Supprimer ces conseils">${icon('trash')}</button>` : ''}</div>
  <p>${esc(a.summary)}</p>
  ${a.goals?.length ? `<div><h3 class="h3">Objectifs</h3><ul>${a.goals.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  ${a.exercises?.length ? `<div><h3 class="h3">Exercices</h3><ul class="ex">${a.exercises.map((x) => `<li><b>${esc(x.title)}</b>\n${esc(x.how)}${x.success ? `\n<span class="muted">Réussi quand : ${esc(x.success)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}
  ${a.advice?.length ? `<div><h3 class="h3">Conseils à l’accompagnateur</h3><ul>${a.advice.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
  <p class="muted small">Proposé par une IA : garde ton jugement, surtout sur le choix de l’endroit.</p></section>`;

export function wireAdvice(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-del-advice]');
    if (b) busy(b, async () => apply(await api.del(`/advice/${b.closest('[data-advice]').dataset.advice}`)));
  });
}

const pickItem = (d, x, i) => `<li><label class="check"><input type="checkbox" value="${i}" checked><span><b>${esc(x.title)}</b>${x.goal ? `<br>${esc(x.goal)}` : ''}
  ${x.why ? `<br><span class="muted">${esc(x.why)}</span>` : ''}<br><span class="muted">${x.parent ? `Dans « ${esc(find(d, x.parent)?.title || '')} »` : 'Nouvelle étape'}</span></span></label>
  ${x.how || x.exercise ? `<details><summary>Voir la fiche</summary><div class="stack" style="margin-top:.7rem">${lessonBody({ ...x, goal: '' })}</div></details>` : ''}</li>`;

/** Leçons proposées par l'IA : on coche celles qu'on garde. */
export function pickSuggestions(d, items, title) {
  const box = dialog(`<h2 class="h2">${esc(title)}</h2><p class="muted">Rien n’est ajouté sans ton accord. Décoche ce qui ne te convient pas.</p><ul class="picks">${items.map((x, i) => pickItem(d, x, i)).join('')}</ul><button type="button" class="btn btn-main" data-add>Ajouter la sélection</button>`, title, { keep: true });
  $('[data-add]', box).addEventListener('click', (e) => {
    const lessons = $$('.picks input:checked', box).map((c) => items[c.value]);
    if (!lessons.length) return box.close();
    busy(e.currentTarget, async () => {
      const next = await api.post(`/learners/${d.learner.id}/lessons/batch`, { lessons });
      box.close();
      apply(next);
      toast('Ajouté au programme.');
    });
  });
}

/** Demande libre à l'IA : une fenêtre, une phrase facultative, puis `run(souhait)`. */
export function askAI({ title, note, placeholder, button, extra = '', run }) {
  if (!aiReady()) return;
  const box = dialog(`<h2 class="h2">${esc(title)}</h2><p>${esc(note)}</p><form class="stack">${extra}<label class="field"><span>Une précision ? (facultatif)</span><textarea name="wish" maxlength="1500" placeholder="${esc(placeholder)}"></textarea></label><p class="muted small" data-wait hidden>${WAIT}</p><button class="btn btn-main">${icon('spark')}${esc(button)}</button></form>`, title, { keep: true });
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    $('[data-wait]', box).hidden = false;
    busy($('.btn-main', box), async () => {
      const show = await run(f);
      // Fenêtre fermée pendant l'attente : le résultat s'affiche quand même.
      box.close();
      show?.();
    }).finally(() => ($('[data-wait]', box).hidden = true));
  });
}

export function proposePlan(d) {
  askAI({
    title: 'Demander un programme à l’IA',
    note: 'Elle écrit un programme complet, adapté au pays et à la boîte de vitesses. Tu le relis avant de l’adopter.',
    placeholder: 'Nous avons une voiture diesel. Nous habitons à la campagne et préparons l’examen pour juin.',
    button: 'Écrire le programme',
    run: async ({ wish }) => {
      const r = await api.post(`/learners/${d.learner.id}/ai/plan`, { wish });
      return () => {
        previewPlan(d, r.stages);
        same(r);
      };
    },
  });
}

function previewPlan(d, stages) {
  const box = dialog(
    `<h2 class="h2">Le programme proposé</h2><p class="muted">${plural(stages.length, 'étape')}, ${plural(stages.reduce((n, s) => n + s.lessons.length, 0), 'leçon')}. Touche une étape pour la lire.</p>
    <ul class="picks">${stages.map((s, i) => `<li><details style="margin:0"><summary><b>${i + 1}. ${esc(s.title)}</b></summary><p>${esc(s.goal)}</p><ul class="stack" style="margin-top:.8rem">${s.lessons.map((l) => `<li><b>${esc(l.title)}</b><br>${esc(l.goal)}</li>`).join('')}</ul></details></li>`).join('')}</ul>
    <div class="row"><button type="button" class="btn btn-main" data-mode="replace">${d.lessons.length ? 'Remplacer le programme actuel' : 'Adopter ce programme'}</button>${d.lessons.length ? '<button type="button" class="btn" data-mode="append">Ajouter à la suite</button>' : ''}</div>`,
    'Le programme proposé',
    { keep: true }
  );
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b) return;
    if (b.dataset.mode === 'replace' && d.remarks.length && !(await confirmBox('Les niveaux déjà donnés repartent de zéro. Les remarques restent dans le carnet.', 'Remplacer'))) return;
    busy(b, async () => {
      const next = await api.post(`/learners/${d.learner.id}/plan`, { stages, mode: b.dataset.mode });
      box.close();
      apply(next);
      toast('Programme adopté.');
    });
  });
}

// ---------------------------------------------------------------- profil de l'enfant

export const learnerFields = (l = {}) => `
  <label class="field"><span>Prénom</span><input name="name" maxlength="40" required autocomplete="off" value="${esc(l.name || '')}"></label>
  <div class="fields">
    <label class="field"><span>Pays</span><select name="country">${Object.entries(state.about.countries).map(([k, c]) => `<option value="${k}" ${k === (l.country || 'ch') ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>
    <label class="field"><span>Boîte de vitesses</span><select name="gearbox"><option value="manual">Manuelle</option><option value="auto" ${l.gearbox === 'auto' ? 'selected' : ''}>Automatique ou électrique</option></select></label>
  </div>`;

export function editLearner(d) {
  const l = d.learner;
  const box = dialog(
    `<h2 class="h2">Profil ${esc(l.name)}</h2><form class="stack">${learnerFields(l)}<p class="muted small">Changer le pays ou la boîte ne modifie pas le programme déjà en place.</p>
      <div class="fields">
        <label class="field"><span>Permis d’élève reçu le</span><input type="date" name="permitDate" value="${esc(l.permitDate || '')}"></label>
        <label class="field"><span>Examen pratique le</span><input type="date" name="examDate" value="${esc(l.examDate || '')}"></label>
        <label class="field"><span>Objectif de kilomètres</span><input name="targetKm" inputmode="numeric" value="${esc(l.targetKm ?? '')}"></label>
      </div>
      <div class="spread"><button class="btn btn-main">Enregistrer</button><button type="button" class="btn btn-ghost danger" data-del>${icon('trash')}Supprimer ce suivi</button></div></form>`,
    'Profil',
    { keep: true }
  );
  $('form', box).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    busy($('.btn-main', box), async () => {
      const next = await api.patch(`/learners/${l.id}`, f);
      const known = state.learners.find((x) => x.id === l.id);
      if (known) known.name = next.learner.name;
      box.close();
      apply(next);
      toast('Profil enregistré.');
    });
  });
  $('[data-del]', box).addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!(await confirmBox(`Supprimer tout le suivi de ${l.name} : programme, sorties, remarques et accès ? C’est définitif.`, 'Tout supprimer'))) return;
    busy(b, async () => {
      await api.del(`/learners/${l.id}`);
      box.close();
      location.hash = '#/';
      window.dispatchEvent(new CustomEvent('l2d:boot'));
    });
  });
}
