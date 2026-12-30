// Une leçon : la fiche à transmettre, le niveau, les remarques, les conseils de l'IA.
import { api } from '../api.js';
import { isParent, loadDetail, state } from '../state.js';
import { $, busy, esc, glyph, icon, levelPicker, LEVELS, plural, toast, today } from '../ui.js';
import { celebrate } from '../scene.js';
import { adviceBox, aiReady, apply, childrenOf, find, isMe, lessonBody, lessonForm, lessonHref, pickSuggestions, planLesson, remarksList, removeLesson, same, WAIT, wireAdvice, wireRemarks } from '../learner.js';

const remarkDrafts = new Map();

export async function render(root, id, lessonId) {
  const d = await loadDetail(id);
  const l = find(d, lessonId);
  if (!l) throw Object.assign(new Error('Cette leçon a été supprimée du programme.'), { status: 404 });
  const parent = find(d, l.parent);
  const kids = childrenOf(d, l.id);
  const remarks = d.remarks.filter((r) => r.lesson === l.id);
  const learnerLevel = remarks.find((r) => r.authorKind === 'learner' && r.level)?.level || null;
  const advice = d.advice.find((a) => a.lesson === l.id);
  const p = isParent();
  const leaves = d.lessons.filter((x) => x.leaf);
  const at = leaves.indexOf(l);
  const [before, after] = at < 0 ? [] : [leaves[at - 1], leaves[at + 1]];
  const draftKey = `${state.me?.user.id || ''}:${l.id}`;
  const draft = remarkDrafts.get(draftKey) || { level: null, text: '' };

  root.innerHTML = `
    <div class="stack"><a class="crumb" href="${parent?.depth ? lessonHref(d, parent.id) : `#/l/${id}/plan`}">${icon('back')}${esc(parent?.title || 'Le programme')}</a>
      <div class="spread"><h1 class="h1">${esc(l.title)}</h1>${p ? `<div class="tools"><button type="button" class="icon-btn" data-edit aria-label="Modifier la leçon">${icon('pencil')}</button><button type="button" class="icon-btn" data-del aria-label="Supprimer la leçon">${icon('trash')}</button></div>` : ''}</div>
      ${l.leaf ? `<p class="row">${glyph(l.level, false)}<b>${LEVELS[l.level].label}</b>${learnerLevel ? `<span class="muted">(${isMe() ? 'ton ressenti' : `ressenti ${esc(d.learner.name)}`} : ${LEVELS[learnerLevel].label.toLowerCase()})</span>` : ''}${l.planned && !p ? '<span class="muted">Prévue pour la prochaine sortie</span>' : ''}</p>` : ''}
      ${l.leaf && p ? `<div><button type="button" class="btn btn-sm" data-plan aria-pressed="${l.planned}">${icon(l.planned ? 'check' : 'plus')}${l.planned ? 'Prévue pour la prochaine sortie' : 'Prévoir pour la prochaine sortie'}</button></div>` : ''}</div>
    <div class="cols">
      <div class="stack">
        ${lessonBody(l) || `<p class="muted">Cette fiche est vide.${p ? ' Complète-la avec le crayon, ou demande à l’IA de la détailler.' : ''}</p>`}
        ${kids.length || p ? `<section class="sec" style="border-top:1px solid var(--line);padding-top:1.3rem">${kids.length ? `<h2 class="h2">${l.depth ? 'Sous-leçons' : 'Leçons'}</h2><ul class="lessons">${kids.map((k) => `<li><a href="${lessonHref(d, k.id)}">${k.leaf ? glyph(k.level) : ''}<span class="lt">${esc(k.title)}</span>${icon('right')}</a></li>`).join('')}</ul>` : ''}
          ${p && l.depth < 2 ? `<div class="row"><button type="button" class="btn btn-sm" data-sub>${icon('plus')}${l.depth ? 'Ajouter une sous-leçon' : 'Ajouter une leçon'}</button><button type="button" class="btn btn-sm" data-detail>${icon('spark')}Détailler avec l’IA</button></div>` : ''}</section>` : ''}
      </div>
      <div class="stack">
        <form class="panel" data-remark-form><h2 class="h2">${p ? (l.leaf ? 'Où en est-on ?' : 'Une remarque ?') : l.leaf ? 'Ton ressenti' : 'Un commentaire ?'}</h2>${l.leaf ? levelPicker('level', draft.level) : ''}
          <label class="field"><span>${p ? 'Remarque' : 'Commentaire'}${l.leaf ? ' (facultatif)' : ''}</span><textarea name="text" maxlength="2000" placeholder="${p ? 'Relâche l’embrayage trop vite quand quelqu’un attend derrière.' : 'Je me sens plus à l’aise, mais j’hésite encore dans les côtes.'}">${esc(draft.text)}</textarea></label>
          <button class="btn btn-main">Enregistrer</button></form>
        <section class="sec"><div class="spread"><h2 class="h2">Remarques</h2>${p ? `<button type="button" class="btn btn-sm" data-advise>${icon('spark')}${advice ? 'Nouveaux conseils' : 'Conseils de l’IA'}</button>` : ''}</div>
          <p class="muted" data-wait hidden>${WAIT}</p>
          ${remarks.length ? remarksList(remarks, { d, titled: false }) : `<p class="muted">${isMe() ? 'Aucune remarque pour cette leçon.' : 'Aucune remarque pour le moment. L’IA peut quand même t’aider à bien commencer.'}</p>`}</section>
      </div></div>
    ${advice ? adviceBox(advice, 'Conseils pour cette leçon') : ''}
    ${before || after ? `<nav class="around" aria-label="Leçons voisines">${before ? `<a href="${lessonHref(d, before.id)}">${icon('back')}<span><small>Leçon précédente</small>${esc(before.title)}</span></a>` : ''}${after ? `<a class="after" href="${lessonHref(d, after.id)}"><span><small>Leçon suivante</small>${esc(after.title)}</span>${icon('right')}</a>` : ''}</nav>` : ''}`;

  wireRemarks(root, d);
  const remarkForm = $('[data-remark-form]', root);
  remarkForm.addEventListener('input', () => {
    const f = new FormData(remarkForm);
    const level = f.get('level') || null;
    const text = String(f.get('text') ?? '');
    if (level || text.trim()) remarkDrafts.set(draftKey, { level, text });
    else remarkDrafts.delete(draftKey);
  });
  remarkForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (!f.level && !f.text.trim()) return toast(l.leaf ? 'Choisis un niveau ou écris une remarque.' : 'Écris une remarque.');
    busy($('.btn-main', e.currentTarget), async () => {
      const next = await api.post(`/lessons/${l.id}/remarks`, { ...f, date: today() });
      remarkDrafts.delete(draftKey);
      apply(next);
      if (!p || !celebrate(d, next)) toast('Enregistré.');
    });
  });
  if (!p) return;
  wireAdvice(root);
  $('[data-plan]', root)?.addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      apply(await planLesson(l, !l.planned));
      toast(l.planned ? 'Retirée de la prochaine sortie.' : 'Elle sera proposée en premier à la prochaine sortie.');
    })
  );
  $('[data-edit]', root).addEventListener('click', () => lessonForm(d, { lesson: l }));
  $('[data-del]', root).addEventListener('click', () => removeLesson(d, l, () => (location.hash = `#/l/${id}/plan`)));
  $('[data-sub]', root)?.addEventListener('click', () => lessonForm(d, { parent: l }));
  const ai = (btn, fn) => {
    if (!aiReady()) return;
    toast(WAIT, { ms: 8000 });
    busy(btn, fn);
  };
  $('[data-detail]', root)?.addEventListener('click', (e) =>
    ai(e.currentTarget, async () => {
      const r = await api.post(`/lessons/${l.id}/ai/detail`);
      const { suggestions } = r;
      pickSuggestions(d, suggestions, plural(suggestions.length, l.depth ? 'sous-leçon proposée' : 'leçon proposée', l.depth ? 'sous-leçons proposées' : 'leçons proposées'));
      same(r);
    })
  );
  $('[data-advise]', root).addEventListener('click', (e) =>
    ai(e.currentTarget, async () => {
      const next = await api.post(`/lessons/${l.id}/ai/advice`);
      // La personne a pu changer de page pendant l'attente : on ne redessine que celle-ci.
      if (root.isConnected) apply(next);
      same(next);
      setTimeout(() => $('.advice')?.scrollIntoView({ behavior: 'smooth' }), 300);
    })
  );
}
