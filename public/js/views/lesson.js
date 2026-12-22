// Une leçon : la fiche à transmettre, le niveau, les remarques, les conseils de l'IA.
import { api } from '../api.js';
import { isParent, loadDetail } from '../state.js';
import { $, busy, esc, glyph, icon, levelPicker, LEVELS, plural, toast } from '../ui.js';
import { adviceBox, aiReady, apply, childrenOf, find, isMe, lessonBody, lessonForm, lessonHref, pickSuggestions, remarksList, removeLesson, WAIT, wireAdvice, wireRemarks } from '../learner.js';

export async function render(root, id, lessonId) {
  const d = await loadDetail(id);
  const l = find(d, lessonId);
  if (!l) throw Object.assign(new Error('Cette leçon a été supprimée du programme.'), { status: 404 });
  const parent = find(d, l.parent);
  const kids = childrenOf(d, l.id);
  const remarks = d.remarks.filter((r) => r.lesson === l.id);
  const advice = d.advice.find((a) => a.lesson === l.id);
  const p = isParent();

  root.innerHTML = `
    <div class="stack"><a class="crumb" href="${parent?.depth ? lessonHref(d, parent.id) : `#/l/${id}/plan`}">${icon('back')}${esc(parent?.title || 'Le programme')}</a>
      <div class="spread"><h1 class="h1">${esc(l.title)}</h1>${p ? `<div class="tools"><button type="button" class="icon-btn" data-edit aria-label="Modifier la leçon">${icon('pencil')}</button><button type="button" class="icon-btn" data-del aria-label="Supprimer la leçon">${icon('trash')}</button></div>` : ''}</div>
      ${l.leaf ? `<p class="row">${glyph(l.level, false)}<b>${LEVELS[l.level].label}</b></p>` : ''}</div>
    <div class="cols">
      <div class="stack">
        ${lessonBody(l) || `<p class="muted">Cette fiche est vide.${p ? ' Complète-la avec le crayon, ou demande à l’IA de la détailler.' : ''}</p>`}
        ${kids.length || p ? `<section class="sec" style="border-top:1px solid var(--line);padding-top:1.3rem">${kids.length ? `<h2 class="h2">${l.depth ? 'Sous-leçons' : 'Leçons'}</h2><ul class="lessons">${kids.map((k) => `<li><a href="${lessonHref(d, k.id)}">${k.leaf ? glyph(k.level) : ''}<span class="lt">${esc(k.title)}</span>${icon('right')}</a></li>`).join('')}</ul>` : ''}
          ${p && l.depth < 2 ? `<div class="row"><button type="button" class="btn btn-sm" data-sub>${icon('plus')}${l.depth ? 'Ajouter une sous-leçon' : 'Ajouter une leçon'}</button><button type="button" class="btn btn-sm" data-detail>${icon('spark')}Détailler avec l’IA</button></div>` : ''}</section>` : ''}
      </div>
      <div class="stack">
        ${
          p
            ? `<form class="panel" data-remark-form><h2 class="h2">${l.leaf ? 'Où en est-on ?' : 'Une remarque ?'}</h2>${l.leaf ? levelPicker('level', null) : ''}
          <label class="field"><span>Remarque${l.leaf ? ' (facultatif)' : ''}</span><textarea name="text" maxlength="2000" placeholder="Relâche l’embrayage trop vite quand quelqu’un attend derrière."></textarea></label>
          <button class="btn btn-main">Enregistrer</button></form>`
            : ''
        }
        <section class="sec"><div class="spread"><h2 class="h2">Remarques</h2>${p ? `<button type="button" class="btn btn-sm" data-advise>${icon('spark')}${advice ? 'Nouveaux conseils' : 'Conseils de l’IA'}</button>` : ''}</div>
          <p class="muted" data-wait hidden>${WAIT}</p>
          ${remarks.length ? remarksList(remarks, { d, titled: false }) : `<p class="muted">${isMe() ? 'Aucune remarque pour cette leçon.' : 'Aucune remarque pour le moment. L’IA peut quand même t’aider à bien commencer.'}</p>`}</section>
      </div></div>
    ${advice ? adviceBox(advice, 'Conseils pour cette leçon') : ''}`;

  if (!p) return;
  wireRemarks(root, d);
  wireAdvice(root);
  $('[data-remark-form]', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    if (!f.level && !f.text.trim()) return toast(l.leaf ? 'Choisis un niveau ou écris une remarque.' : 'Écris une remarque.');
    busy($('.btn-main', e.currentTarget), async () => {
      const before = d.focus.number;
      const next = await api.post(`/lessons/${l.id}/remarks`, f);
      apply(next);
      const now = find(next, next.focus.stage);
      toast(next.focus.number > before && now ? `Étape terminée. On passe à « ${now.title} ».` : 'Enregistré.');
    });
  });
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
      const { suggestions } = await api.post(`/lessons/${l.id}/ai/detail`);
      pickSuggestions(d, suggestions, plural(suggestions.length, l.depth ? 'sous-leçon proposée' : 'leçon proposée', l.depth ? 'sous-leçons proposées' : 'leçons proposées'));
    })
  );
  $('[data-advise]', root).addEventListener('click', (e) =>
    ai(e.currentTarget, async () => {
      const next = await api.post(`/lessons/${l.id}/ai/advice`);
      // La personne a pu changer de page pendant l'attente : on ne redessine que celle-ci.
      if (root.isConnected) apply(next);
      setTimeout(() => $('.advice')?.scrollIntoView({ behavior: 'smooth' }), 300);
    })
  );
}
