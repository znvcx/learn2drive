// « En ce moment » : où en est l'enfant, ce qu'il faut retravailler, et la suite.
import { api } from '../api.js';
import { store } from '../store.js';
import { isParent, loadDetail } from '../state.js';
import { $, day, daysTo, duration, esc, glyph, icon, km, plural, TAGS } from '../ui.js';
import { adviceBox, apply, askAI, editLearner, find, isMe, lastRemark, lessonHref, nextItems, same, wireAdvice } from '../learner.js';
import { firstTime, scene } from '../scene.js';

const addMonths = (d, n) => {
  const x = new Date(`${d}T12:00:00`);
  x.setMonth(x.getMonth() + n);
  return x.toLocaleDateString('sv-SE');
};

export async function render(root, id) {
  const d = await loadDetail(id);
  const { learner: l, focus, stats } = d;
  const stage = focus.stage && find(d, focus.stage);
  const next = focus.nextStage && find(d, focus.nextStage);
  const last = d.drives[0];
  const plan = d.advice.find((a) => !a.lesson);
  const draft = store.get('draft');
  const me = isMe();
  const items = nextItems(d).map((x) => find(d, x));
  const more = focus.rework.filter((x) => !items.some((y) => y.id === x)).length;

  // Une seule liste : ce qui est choisi, ce qui coince, puis la suite. La forme à gauche dit le reste.
  const line = (x) => {
    const said = x.planned ? (me ? 'Choisi pour toi' : 'Tu l’as choisie') : x.level === 'rework' ? lastRemark(d, x.id)?.text : '';
    return `<li><a href="${lessonHref(d, x.id)}">${glyph(x.level)}<span>${esc(x.title)}${said ? `<small>${esc(said)}</small>` : ''}</span></a></li>`;
  };
  const sign = !d.lessons.length
    ? `<h1 class="h1">Le programme est vide</h1><p>${me ? 'Ton parent ne l’a pas encore préparé.' : 'Pars du programme prêt à l’emploi, demande-le à l’IA ou écris-le toi-même.'}</p>`
    : `<div><p class="sign-num">${esc(l.name)}${stage ? `, étape ${focus.number} sur ${focus.stages}` : ', au bout du programme'}</p>
        <h1 class="h1">${stage ? esc(stage.title) : 'Tout est acquis. Place à l’examen.'}</h1></div>
      ${items.length ? `<section><h2>À la prochaine sortie</h2><ul class="dest">${items.map(line).join('')}</ul>${more ? `<p>et ${plural(more, 'autre point', 'autres points')} à retravailler, dans le programme</p>` : ''}</section>` : ''}
      ${next || !me ? `<div class="spread">${next ? `<p>Ensuite : ${esc(next.title)}</p>` : '<span></span>'}${me ? '' : `<button type="button" class="btn btn-sm" data-prepare>${icon('spark')}Préparer avec l’IA</button>`}</div>` : ''}`;
  const go = me ? '' : d.lessons.length ? `<a class="btn btn-go" href="#/l/${id}/drive">${icon('play')}${draft?.learner === id ? 'Reprendre la sortie' : 'Démarrer une sortie'}</a>` : `<a class="btn btn-go" href="#/l/${id}/plan">Préparer le programme</a>`;
  const ahead = d.lessons.filter((x) => x.depth === 0).map((_, i) => i + 1).filter((n) => stage && n > focus.number);

  const seen = new Set(d.drives.flatMap((x) => x.tags));
  const missing = Object.keys(TAGS).filter((t) => !seen.has(t) && !['parking', 'brouillard', 'neige'].includes(t));
  const wait = l.permitDate && d.country.waitMonths ? addMonths(l.permitDate, d.country.waitMonths) : null;
  const exam = l.examDate && daysTo(l.examDate) >= 0 ? daysTo(l.examDate) : null;
  const facts = [
    exam !== null && `Examen pratique ${exam === 0 ? 'aujourd’hui' : exam === 1 ? 'demain' : `dans ${exam} jours`}, le ${esc(day(l.examDate))}.`,
    exam > 7 && l.targetKm > stats.km && `Il reste ${km(Math.ceil(l.targetKm - stats.km))} : environ ${km(Math.ceil((l.targetKm - stats.km) / (exam / 7)))} par semaine d’ici là.`,
    exam === null && wait && daysTo(wait) > 0 && `Examen possible dès le ${esc(day(wait))}${d.country.waitNote ? `, ${esc(d.country.waitNote)}` : ''}.`,
    stats.drives >= 5 && missing.length && `Pas encore essayé : ${missing.map((t) => TAGS[t].toLowerCase()).join(', ')}.`,
  ].filter(Boolean);
  const gauge = (value, max, text) => `<div class="gauge"><p>${text}</p><div class="bar" aria-hidden="true"><i style="width:${max ? Math.min(100, (value / max) * 100) : 0}%"></i></div></div>`;

  root.innerHTML = `
    ${scene(`<div class="sign gantry"><div class="sign-in">${sign}</div></div>`, { onRoad: go, ahead, arrive: firstTime(`${id} ${stats.drives}`) })}
    ${d.lessons.length ? strip(d) : ''}
    ${plan ? adviceBox(plan, 'La prochaine sortie') : ''}
    <div class="cols">
      <section class="sec"><h2 class="h2">La dernière fois</h2>
        ${
          last
            ? `<p class="muted">${esc(day(last.date))}${[last.minutes && duration(last.minutes), last.km && km(last.km)].filter(Boolean).map((x) => `, ${x}`).join('')}${last.author ? `, avec ${esc(last.author)}` : ''}</p>
            ${last.note ? `<p class="said">${esc(last.note)}</p>` : ''}
            <p><a href="#/l/${id}/logbook">Ouvrir le carnet</a></p>`
            : `<p>${me ? 'Tes sorties et les remarques de ton parent apparaîtront ici.' : 'Après chaque sortie, tu racontes comment ça s’est passé. Tu retrouves tout ici avant la suivante.'}</p>`
        }</section>
      <section class="sec"><h2 class="h2">Le chemin parcouru</h2>
        ${gauge(stats.acquired, stats.lessons, `<b>${stats.acquired}</b> ${stats.acquired > 1 ? 'leçons acquises' : 'leçon acquise'} sur ${stats.lessons}`)}
        ${l.targetKm ? gauge(stats.km, l.targetKm, `<b>${km(stats.km)}</b> sur ${km(l.targetKm)}`) : `<p><b>${km(stats.km)}</b></p>`}
        ${facts.map((f) => `<p>${f}</p>`).join('')}
        ${me ? '' : `<div class="row">${l.hasAccount ? '' : `<a class="btn btn-sm" href="#/family">${icon('users')}Donner un accès à ${esc(l.name)}</a>`}<button type="button" class="btn btn-sm" data-profile>${icon('pencil')}Dates et objectifs</button></div>`}
      </section></div>`;

  if (!isParent()) return;
  wireAdvice(root);
  $('[data-profile]', root).addEventListener('click', () => editLearner(d));
  $('[data-prepare]', root)?.addEventListener('click', () => prepare(d));
}

/** L'avancement comme une route : une portion par étape, la voiture sur celle en cours. */
function strip(d) {
  const stages = [];
  const leavesByStage = new Map();
  for (const x of d.lessons) {
    if (x.depth === 0) stages.push(x);
    if (x.leaf) {
      let s = leavesByStage.get(x.stage);
      if (!s) leavesByStage.set(x.stage, (s = []));
      s.push(x);
    }
  }
  return `<nav class="strip" aria-label="Avancement par étape"><div class="strip-road">${stages
    .map((s, i) => {
      const leaves = leavesByStage.get(s.id) || [];
      const done = leaves.filter((x) => x.level === 'acquired').length;
      return `<a href="${lessonHref(d, s.id)}" style="--done:${Math.round((done / leaves.length) * 100)}%" ${s.id === d.focus.stage ? 'aria-current="step"' : ''} title="${i + 1}. ${esc(s.title)}" aria-label="Étape ${i + 1}, ${esc(s.title)} : ${done} acquis sur ${leaves.length}"></a>`;
    })
    .join('')}</div></nav>`;
}

function prepare(d) {
  askAI({
    title: 'Préparer la prochaine sortie',
    note: 'L’IA relit les dernières remarques et propose un déroulé adapté au temps que vous avez.',
    placeholder: 'Il pleut, et nous devons passer à la gare.',
    button: 'Préparer',
    extra: `<label class="field"><span>Temps disponible</span><select name="minutes">${[20, 30, 45, 60, 90, 120].map((m) => `<option value="${m}" ${m === 45 ? 'selected' : ''}>${duration(m)}</option>`).join('')}</select></label>`,
    run: async (f) => {
      const next = await api.post(`/learners/${d.learner.id}/ai/outing`, f);
      return () => {
        apply(next);
        same(next);
      };
    },
  });
}
