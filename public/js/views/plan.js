// Le programme : les étapes le long d'une route, l'étape en cours ouverte.
import { api } from '../api.js';
import { isParent, loadDetail } from '../state.js';
import { $, $$, busy, confirmBox, esc, glyph, icon, plural, toast } from '../ui.js';
import { apply, askAI, find, isMe, lessonForm, lessonHref, norm, pickSuggestions, proposePlan, removeLesson, same } from '../learner.js';

let editing = false;
const opened = new Map(); // enfant → étapes ouvertes

export async function render(root, id) {
  const d = await loadDetail(id);
  const edit = editing && isParent();
  const byParent = new Map();
  const leavesByStage = new Map();
  for (const x of d.lessons) {
    let p = byParent.get(x.parent);
    if (!p) byParent.set(x.parent, (p = []));
    p.push(x);
    if (x.leaf) {
      let s = leavesByStage.get(x.stage);
      if (!s) leavesByStage.set(x.stage, (s = []));
      s.push(x);
    }
  }
  const children = (pid) => byParent.get(pid) || [];
  const stages = children(null);
  if (!opened.has(id)) opened.set(id, new Set([d.focus.stage]));
  const open = opened.get(id);

  if (!stages.length) return empty(root, d);

  const tools = (x, list) =>
    edit
      ? `<span class="tools" data-id="${esc(x.id)}"><button type="button" class="icon-btn" data-up ${x === list[0] ? 'disabled' : ''} aria-label="Monter ${esc(x.title)}">${icon('up')}</button><button type="button" class="icon-btn" data-down ${x === list.at(-1) ? 'disabled' : ''} aria-label="Descendre ${esc(x.title)}">${icon('down')}</button><button type="button" class="icon-btn" data-edit aria-label="Modifier ${esc(x.title)}">${icon('pencil')}</button><button type="button" class="icon-btn" data-del aria-label="Supprimer ${esc(x.title)}">${icon('trash')}</button></span>`
      : '';
  const row = (x, list) => {
    const kids = children(x.id);
    const done = kids.filter((k) => k.level === 'acquired').length;
    return `<li class="d${x.depth}" data-find="${esc(norm(`${x.title} ${x.goal}`))}"><a href="${lessonHref(d, x.id)}">${x.leaf ? glyph(x.level) : glyph(done === kids.length ? 'acquired' : kids.some((k) => k.level === 'rework') ? 'rework' : kids.some((k) => k.level !== 'todo') ? 'progress' : 'todo')}<span class="lt">${esc(x.title)}${kids.length ? `<small>${done} sur ${kids.length} acquis</small>` : x.planned ? '<small>Prévue pour la prochaine sortie</small>' : ''}</span>${edit ? '' : icon('right')}</a>${tools(x, list)}</li>${kids.map((k) => row(k, kids)).join('')}`;
  };

  root.innerHTML = `
    <div class="stack"><div class="spread"><h1 class="h1">Le programme</h1>
      ${isParent() ? `<div class="row"><button type="button" class="btn btn-sm" data-ai>${icon('spark')}Compléter avec l’IA</button><button type="button" class="btn btn-sm ${edit ? 'btn-main' : ''}" data-toggle>${edit ? `${icon('check')}Terminer` : `${icon('pencil')}Modifier`}</button></div>` : ''}</div>
      <input type="search" data-search placeholder="Chercher : rond-point, créneau…" aria-label="Chercher une leçon"><p class="muted" data-none role="status" hidden>Aucune leçon ne correspond.</p></div>
    <ol class="road ${edit ? 'editing' : ''}">${stages
      .map((s, i) => {
        const leaves = leavesByStage.get(s.id) || [];
        const done = leaves.filter((x) => x.level === 'acquired').length;
        const rework = leaves.filter((x) => x.level === 'rework').length;
        const kids = children(s.id);
        return `<li class="stage ${s.id === d.focus.stage ? 'is-now' : ''} ${done === leaves.length ? 'is-done' : ''}"><span class="stage-n" aria-hidden="true">${i + 1}</span>
        <details data-stage="${esc(s.id)}" ${open.has(s.id) ? 'open' : ''}><summary><span class="stage-t"><b>${esc(s.title)}</b><small>${s.id === d.focus.stage ? 'Étape en cours, ' : ''}${done} sur ${leaves.length} acquis${rework ? `, ${rework} à retravailler` : ''}</small></span>${icon('down')}</summary>
        <div class="stage-body">${s.goal ? `<p class="stage-goal">${esc(s.goal)}</p>` : ''}
          ${kids.length ? `<ul class="lessons">${kids.map((k) => row(k, kids)).join('')}</ul>` : `<p><a href="${lessonHref(d, s.id)}">Ouvrir la fiche</a></p>`}
          ${edit ? `<div class="spread"><button type="button" class="btn btn-sm" data-add="${esc(s.id)}">${icon('plus')}Ajouter une leçon</button><span class="row"><span class="muted">Cette étape</span>${tools(s, stages)}</span></div>` : ''}</div></details></li>`;
      })
      .join('')}</ol>
    ${
      edit
        ? `<div class="row"><button type="button" class="btn" data-add="">${icon('plus')}Ajouter une étape</button><button type="button" class="btn btn-ghost" data-new>${icon('spark')}Nouveau programme par l’IA</button><button type="button" class="btn btn-ghost" data-builtin>Revenir au programme intégré</button></div>`
        : ''
    }`;

  const search = $('[data-search]', root);
  search.addEventListener('input', () => {
    const q = norm(search.value.trim());
    let any = false;
    $$('.stage', root).forEach((s) => {
      const rows = $$('[data-find]', s);
      const named = norm($('summary b', s).textContent).includes(q);
      rows.forEach((r) => (r.hidden = !named && !r.dataset.find.includes(q)));
      s.hidden = !named && rows.every((r) => r.hidden);
      any ||= !s.hidden;
      const box = $('details', s);
      box.open = q ? !s.hidden : open.has(box.dataset.stage);
    });
    $('[data-none]', root).hidden = any;
  });
  // Pendant une recherche, les étapes s'ouvrent toutes seules : ce n'est pas un choix à retenir.
  root.addEventListener('toggle', (e) => !search.value.trim() && e.target.dataset?.stage && open[e.target.open ? 'add' : 'delete'](e.target.dataset.stage), true);
  if (!isParent()) return undefined;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const x = find(d, b.closest('[data-id]')?.dataset.id);
    const has = (k) => b.dataset[k] !== undefined;
    if (has('toggle')) {
      editing = !editing;
      apply(d);
    } else if (has('ai')) improve(d);
    else if (has('new')) proposePlan(d);
    else if (has('builtin')) builtin(d, b);
    else if (has('add')) lessonForm(d, { parent: find(d, b.dataset.add) || null });
    else if (x && has('edit')) lessonForm(d, { lesson: x });
    else if (x && has('del')) removeLesson(d, x);
    else if (x && (has('up') || has('down'))) {
      const dir = has('up') ? 'up' : 'down';
      await busy(b, async () => apply(await api.post(`/lessons/${x.id}/move`, { dir })));
      // La page est redessinée : le bouton garde la main, pour enchaîner.
      // Arrivé au bout de la liste, ce bouton est désactivé : un autre de la même ligne prend le relais.
      setTimeout(() => ($(`[data-id="${x.id}"] [data-${dir}]:enabled`) || $(`[data-id="${x.id}"] button:enabled`))?.focus(), 250);
    }
  });
  return undefined;
}

async function builtin(d, b) {
  if (d.lessons.length && !(await confirmBox('Remplacer tout le programme par le programme intégré ? Les niveaux repartent de zéro. Les remarques restent dans le carnet.', 'Remplacer'))) return;
  busy(b, async () => {
    apply(await api.post(`/learners/${d.learner.id}/plan`, { builtin: true }));
    toast('Programme en place.');
  });
}

function improve(d) {
  askAI({
    title: 'Améliorer le programme',
    note: 'L’IA lit le programme et les remarques, puis propose des leçons à ajouter. Tu choisis lesquelles.',
    placeholder: 'Ajoute de quoi gagner en confiance sur les ronds-points à deux voies.',
    button: 'Proposer des leçons',
    run: async ({ wish }) => {
      const r = await api.post(`/learners/${d.learner.id}/ai/improve`, { wish });
      return () => {
        pickSuggestions(d, r.suggestions, `${plural(r.suggestions.length, 'proposition')} de l’IA`);
        same(r);
      };
    },
  });
}

function empty(root, d) {
  root.innerHTML = isMe()
    ? '<section class="empty"><h1 class="h1">Pas encore de programme</h1><p>Ton parent ne l’a pas encore préparé.</p></section>'
    : `<section class="empty"><h1 class="h1">Par où commencer ?</h1><p>Le programme intégré couvre tout, du réglage du siège à l’examen blanc. Tu peux aussi en demander un sur mesure à l’IA, ou écrire le tien.</p>
      <div class="row"><button type="button" class="btn btn-main" data-builtin>Prendre le programme intégré</button><button type="button" class="btn" data-new>${icon('spark')}Demander à l’IA</button><button type="button" class="btn" data-own>${icon('plus')}Écrire le mien</button></div></section>`;
  $('[data-builtin]', root)?.addEventListener('click', (e) => builtin(d, e.currentTarget));
  $('[data-new]', root)?.addEventListener('click', () => proposePlan(d));
  $('[data-own]', root)?.addEventListener('click', () => {
    editing = true;
    lessonForm(d);
  });
}
