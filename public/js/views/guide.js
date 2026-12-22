// Conseils à l'accompagnateur, et règles du pays de chaque enfant.
import { state } from '../state.js';
import { esc } from '../ui.js';

const PARTS = [
  ['Avant la sortie', ['Choisissez ensemble un ou deux objectifs, pas plus. Le panneau bleu de l’accueil les propose.', 'Quarante-cinq minutes suffisent au début. Mieux vaut deux courtes sorties par semaine qu’une longue par mois.', 'Partez quand vous avez le temps et l’esprit reposé. Si l’un de vous est tendu, reportez.', 'Prends le volant jusqu’à l’endroit choisi, tant que l’élève ne se sent pas de faire le trajet.']],
  ['Pendant la conduite', ['Annonce tôt, dans cet ordre : où, puis quoi. « Au prochain carrefour, à droite. »', 'Une consigne à la fois, courte et calme. Garde les explications pour l’arrêt.', 'Dis ce qu’il faut faire plutôt que ce qu’il ne faut pas faire : « regarde loin » au lieu de « ne regarde pas le capot ».', 'Pose des questions : « que vois-tu ? », « que va faire ce vélo ? ». L’élève qui parle montre ce qu’il a vu.', 'Regarde aussi ses yeux, et surveille toi-même l’arrière. Un second rétroviseur intérieur à ventouse aide beaucoup.']],
  ['Si ça devient dangereux', ['Un mot convenu d’avance, toujours le même : « stop » veut dire freiner, tout de suite.', 'Tu peux tenir le volant d’une main et serrer le frein de stationnement. Entraînez-vous à l’arrêt pour savoir comment il réagit : un frein électrique se tient tiré.', 'Ensuite, arrêtez-vous, respirez, et parlez-en sans reproche.']],
  ['Après la sortie', ['Laisse l’élève parler en premier : ce qui a marché, ce qui a été difficile.', 'Commence par une réussite, puis choisis un seul point à retravailler.', 'Note-le tout de suite dans l’application : dans une semaine, vous l’aurez oublié tous les deux.', 'Une leçon est acquise quand elle réussit trois fois de suite, à des moments différents, sans que tu dises rien.']],
  ['Avec un professionnel', ['Quelques leçons avec un moniteur, tôt, évitent de prendre de mauvaises habitudes. Il a aussi des doubles commandes.', 'Demande-lui ce qu’il faut travailler en famille, et ajoute-le au programme.', 'Tes propres habitudes comptent : l’élève conduira comme tu conduis.']],
];

export async function render(root) {
  const ids = state.learners.length ? [...new Set(state.learners.map((l) => l.country))] : Object.keys(state.about.countries);
  const checked = new Date(`${state.about.rulesChecked}-15`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  root.innerHTML = `<h1 class="h1">Bien accompagner</h1><div class="cols"><div>${PARTS.map(([h, list]) => `<section class="sec prose"><h2 class="h2">${h}</h2><ul>${list.map((x) => `<li>${x}</li>`).join('')}</ul></section>`).join('')}</div>
    <div class="stack">${ids
      .map((k) => state.about.countries[k])
      .map((c) => `<section class="panel"><h2 class="h2">Les règles, ${esc(c.label)}</h2><ul class="stack">${c.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>${c.source ? `<p class="small">Source : <a href="${esc(c.source.url)}" target="_blank" rel="noopener noreferrer">${esc(c.source.label)}</a></p>` : ''}</section>`)
      .join('')}<p class="muted small">Rappel vérifié en ${esc(checked)}. Les règles changent : le site officiel fait foi.</p></div></div>`;
}
