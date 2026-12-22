// Conseils à l'accompagnateur, et règles du pays de chaque enfant.
import { api } from '../api.js';
import { currentLearner, isParent, learnerInfo, state } from '../state.js';
import { $, busy, de, esc, icon } from '../ui.js';
import { aiReady, same, WAIT } from '../learner.js';

const PARTS = [
  ['Avant la sortie', ['Choisissez ensemble un ou deux objectifs, pas plus. Le panneau bleu de l’accueil les propose.', 'Quarante-cinq minutes suffisent au début. Mieux vaut deux courtes sorties par semaine qu’une longue par mois.', 'Partez quand vous avez le temps et l’esprit reposé. Si l’un de vous est tendu, reportez.', 'Prends le volant jusqu’à l’endroit choisi, tant que l’élève ne se sent pas de faire le trajet.']],
  ['Pendant la conduite', ['Annonce tôt, dans cet ordre : où, puis quoi. « Au prochain carrefour, à droite. »', 'Une consigne à la fois, courte et calme. Garde les explications pour l’arrêt.', 'Dis ce qu’il faut faire plutôt que ce qu’il ne faut pas faire : « regarde loin » au lieu de « ne regarde pas le capot ».', 'Pose des questions : « que vois-tu ? », « que va faire ce vélo ? ». L’élève qui parle montre ce qu’il a vu.', 'Regarde aussi ses yeux, et surveille toi-même l’arrière. Un second rétroviseur intérieur à ventouse aide beaucoup.']],
  ['Si ça devient dangereux', ['Un mot convenu d’avance, toujours le même : « stop » veut dire freiner, tout de suite.', 'Tu peux tenir le volant d’une main et serrer le frein de stationnement. Entraînez-vous à l’arrêt pour savoir comment il réagit : un frein électrique se tient tiré.', 'Ensuite, arrêtez-vous, respirez, et parlez-en sans reproche.']],
  ['Après la sortie', ['Laisse l’élève parler en premier : ce qui a marché, ce qui a été difficile.', 'Commence par une réussite, puis choisis un seul point à retravailler.', 'Note-le tout de suite dans l’application : dans une semaine, vous l’aurez oublié tous les deux.', 'Une leçon est acquise quand elle réussit trois fois de suite, à des moments différents, sans que tu dises rien.']],
  ['Avec un professionnel', ['Quelques leçons avec un moniteur, tôt, évitent de prendre de mauvaises habitudes. Il a aussi des doubles commandes.', 'Demande-lui ce qu’il faut travailler en famille, et ajoute-le au programme.', 'Tes propres habitudes comptent : l’élève conduira comme tu conduis.']],
];

const ASK = ['Comment rester calme quand il y a un problème ?', 'Quand passer du parking à la vraie rue ?', 'Que faire quand la voiture cale au feu ?'];

export async function render(root) {
  const ids = state.learners.length ? [...new Set(state.learners.map((l) => l.country))] : Object.keys(state.about.countries);
  const checked = new Date(`${state.about.rulesChecked}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const who = currentLearner();
  const ask = isParent() && who;
  root.innerHTML = `<h1 class="h1">Bien accompagner</h1>
    ${ask ? `<section class="panel ask-ai"><form class="stack"><label class="field"><span class="h2">Une question ?</span><textarea name="wish" rows="2" maxlength="600" required placeholder="Il freine trop tard en ville. Comment lui apprendre à anticiper ?"></textarea></label>
      <div class="chips">${ASK.map((x) => `<button type="button" class="chip" data-ask>${esc(x)}</button>`).join('')}</div>
      <div class="spread"><small class="muted">L’IA tient compte de l’étape et des remarques ${esc(de(learnerInfo(who).name))}.</small><button class="btn btn-main">${icon('spark')}Demander</button></div></form><p class="muted small" data-wait role="status" hidden>${WAIT}</p><div data-answer aria-live="polite"></div></section>` : ''}
    <div class="cols"><div class="folds">${PARTS.map(([h, list], i) => `<details class="fold" ${i ? '' : 'open'}><summary><h2 class="h2">${h}</h2>${icon('down')}</summary><ul class="prose">${list.map((x) => `<li>${x}</li>`).join('')}</ul></details>`).join('')}</div>
    <div class="stack">${ids
      .map((k) => state.about.countries[k])
      .map((c) => `<section class="panel"><h2 class="h2">Les règles, ${esc(c.label)}</h2><ul class="stack">${c.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${c.source ? `<p class="small">Source : <a href="${esc(c.source.url)}" target="_blank" rel="noopener noreferrer">${esc(c.source.label)}</a></p>` : ''}</section>`)
      .join('')}<p class="muted small">Rappel vérifié en ${esc(checked)}. Les règles changent : le site officiel fait foi.</p></div></div>`;  if (!ask) return;
  const form = $('form', root);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!aiReady()) return;
    const wait = $('[data-wait]', root);
    wait.hidden = false;
    busy($('.btn-main', form), async () => {
      const r = await api.post(`/learners/${who}/ai/ask`, { wish: form.wish.value });
      $('[data-answer]', root).innerHTML = `<div class="answer"><p>${esc(r.answer)}</p>${r.steps.length ? `<ol class="how">${r.steps.map((x) => `<li><span>${esc(x)}</span></li>`).join('')}</ol>` : ''}<p class="muted small">Réponse d’une IA : garde ton jugement.</p></div>`;
      same(r);
    }).finally(() => (wait.hidden = true));
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ask]');
    if (!b) return;
    form.wish.value = b.textContent;
    form.requestSubmit();
  });
}
