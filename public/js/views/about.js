import { state } from '../state.js';
import { esc } from '../ui.js';

export async function render(root) {
  root.innerHTML = `<h1 class="h1">À propos</h1><div>
  <section class="sec prose"><p>${esc(state.about.name)} aide un parent à apprendre la conduite pratique à ses enfants, dans la voiture de la famille. Le programme va du réglage du siège à l’examen blanc. La théorie est supposée acquise.</p></section>
  <section class="sec prose"><h2 class="h2">Comment ça marche</h2><ul>
    <li>L’accueil montre l’étape en cours, les points à retravailler et la suite.</li>
    <li>Pendant une sortie, tu donnes un niveau à chaque leçon : à retravailler, en progrès ou acquis.</li>
    <li>Quand toutes les leçons d’une étape sont acquises, l’étape suivante prend sa place.</li>
    <li>Le programme se modifie librement, à la main ou avec l’aide d’une IA.</li></ul></section>
  <section class="sec prose"><h2 class="h2">Qui voit quoi</h2><ul>
    <li>Les parents d’une famille voient et modifient tout le suivi de leurs enfants.</li>
    <li>Un enfant voit son propre suivi et les remarques écrites pour lui. Il ne peut rien modifier.</li>
    <li>Une famille ne voit jamais les données d’une autre.</li>
    <li>La personne qui administre l’instance gère les comptes. Elle a aussi accès à la base de données, donc techniquement à tout.</li></ul></section>
  <section class="sec prose"><h2 class="h2">Tes données et l’IA</h2>
    <p>Tout est enregistré sur le serveur de cette instance. Aucune publicité, aucun traceur, aucune police ni image chargée ailleurs. Si la personne qui l’administre l’a accepté, cette instance envoie chaque semaine sa version et son nombre de comptes à ping.zrx.one. Rien sur toi.</p>
    <p>L’IA n’est appelée que lorsqu’un parent le demande, avec la clé qu’il a choisie. Le fournisseur reçoit le programme, les niveaux, les remarques, les dates et le pays. Le prénom de l’enfant est remplacé par « l’élève » ; les autres noms écrits dans une remarque partent tels quels. Les clés sont chiffrées et ne reviennent jamais au navigateur.</p></section>
  <section class="sec prose"><h2 class="h2">Prudence</h2><p>Ces fiches ne remplacent ni un moniteur, ni les règles de ton pays. Tu restes responsable de la sécurité : choisis des endroits autorisés, avance au rythme de l’élève, et fais-toi aider par un professionnel dès que quelque chose bloque.</p></section>
  <section class="sec prose"><h2 class="h2">Logiciel libre</h2><p>Learn2Drive est publié sous licence MIT. <a href="https://github.com/znvcx/learn2drive" target="_blank" rel="noopener noreferrer">Le code source</a> est ouvert, et <a href="https://github.com/znvcx/learn2drive/issues" target="_blank" rel="noopener noreferrer">tes idées sont les bienvenues</a>. Police Overpass, sous licence OFL.</p><p><a href="#/changelog">Voir les nouveautés</a>. Version ${esc(state.about.version)}.</p></section></div>`;
}
