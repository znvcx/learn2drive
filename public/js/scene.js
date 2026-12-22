// La vue à travers le pare-brise : une route en perspective, un ciel qui suit l'heure, les prochaines étapes au bord.
// Tout est dessiné en CSS et en SVG ; seul le déplacement est animé, et jamais si la personne a réduit les animations.
import { esc, icon } from './ui.js';

const hills = `<svg class="hills" viewBox="0 0 1200 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <path class="far" d="M0 200V96l90-34 74 26 118-68 92 58 84-30 130 62 96-44 88 30 122-76 104 62 98-26 104 48v96z"/>
  <path class="near" d="M0 200v-48c120-34 230-30 340-8s210 22 330-4 220-34 320-12 150 26 210 16v56z"/></svg>`;

const skyNow = () => {
  const h = new Date().getHours();
  return h < 5 || h >= 21 ? 'late' : h < 9 ? 'dawn' : h >= 17 ? 'dusk' : 'noon';
};

/** Une plaque numérotée au bord de la route, plus petite quand elle est plus loin. */
const post = (n, i) => `<i class="post" style="--z:${-(420 + i * 620)}px"><b>${n}</b></i>`;

const road = (ahead = []) => `<div class="ground" aria-hidden="true"><div class="tarmac"><i class="dashes"></i></div>${ahead.slice(0, 3).map(post).join('')}</div>`;

/** Grand décor. content : ce qui est suspendu au-dessus de la route. onRoad : ce qui est posé dessus. arrive : la voiture roule, puis s'arrête. */
export const scene = (content, { onRoad = '', ahead = [], arrive = false, tag = 'section' } = {}) =>
  `<${tag} class="scene sky-${skyNow()} ${arrive ? 'arrive' : ''}">${hills}${road(ahead)}<div class="scene-in">${content}</div><div class="on-road">${onRoad}</div></${tag}>`;

/** Le chrono : la même route, qui défile tant qu'on roule. */
export const roadTimer = (inside) => `<div class="timer scene sky-${skyNow()}">${hills}${road()}${inside}</div>`;

let shown = '';
/** Vrai la première fois que cette clé est montrée : l'arrivée ne se rejoue pas à chaque retour sur la page. */
export const firstTime = (key) => shown !== key && !!(shown = key);

/** Étape franchie : on roule jusqu'au panneau suivant. */
export function stageDone(done, next, numbers) {
  const d = document.createElement('dialog');
  d.className = 'passed';
  d.setAttribute('aria-label', 'Étape franchie');
  d.innerHTML = scene(
    `<div class="passed-t"><p>${icon('check')}Étape ${numbers.done} franchie</p><p class="passed-name">${esc(done.title)}</p></div>
     <div class="sign gantry"><div class="sign-in"><p class="sign-num">${next ? `Étape ${numbers.next}` : 'Fin du programme'}</p><h2 class="h1">${next ? esc(next.title) : 'Place à l’examen'}</h2></div></div>`,
    { onRoad: '<button type="button" class="btn btn-go">Continuer</button>', arrive: true, tag: 'div' }
  );
  d.addEventListener('click', (e) => e.target.closest('button') && d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
}

/** Compare le suivi avant et après : célèbre l'étape si elle vient d'être franchie. Renvoie vrai dans ce cas. */
export function celebrate(before, after) {
  const leaves = (d, id) => d.lessons.filter((l) => l.stage === id && l.leaf);
  const complete = (d, id) => leaves(d, id).length > 0 && leaves(d, id).every((l) => l.level === 'acquired');
  const id = before.focus.stage;
  const stages = after.lessons.filter((l) => l.depth === 0);
  const i = stages.findIndex((s) => s.id === id);
  if (i < 0 || complete(before, id) || !complete(after, id)) return false;
  const next = stages.find((s) => s.id === after.focus.stage);
  stageDone(stages[i], next, { done: i + 1, next: stages.indexOf(next) + 1 });
  return true;
}
