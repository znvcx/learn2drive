// « En ce moment » : où en est l'enfant, ce qu'il faut retravailler, et la suite.
import { api } from '../api.js';
import { store } from '../store.js';
import { isParent, loadDetail } from '../state.js';
import { $, day, daysTo, duration, esc, glyph, icon, km, plural, TAGS } from '../ui.js';
import { adviceBox, apply, askAI, editLearner, find, isMe, leavesOf, lessonHref, remarksList, wireAdvice } from '../learner.js';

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

  const dest = (ids) => `<ul class="dest">${ids.map((x) => find(d, x)).map((x) => `<li><a href="${lessonHref(d, x.id)}">${glyph(x.level)}<span>${esc(x.title)}</span></a></li>`).join('')}</ul>`;
  const after = !stage || focus.planned.length
    ? ''
    : focus.rework.length
      ? `Une fois ${focus.rework.length > 1 ? 'ces points acquis' : 'ce point acquis'}, ${focus.next.length ? 'on continue l’étape' : next ? `on passe à l’étape « ${esc(next.title)} »` : 'le programme est terminé'}.`
      : next && focus.next.length === leavesOf(d, stage.id).filter((x) => x.level !== 'acquired').length
        ? `Ensuite, on passe à l’étape « ${esc(next.title)} ».`
        : '';

  const sign = !d.lessons.length
    ? `<h1 class="h1">Le programme est vide</h1><p>${me ? 'Ton parent ne l’a pas encore préparé.' : 'Pars du programme prêt à l’emploi, demande-le à l’IA ou écris-le toi-même.'}</p>${me ? '' : `<div class="row"><a class="btn btn-go" href="#/l/${id}/plan">Préparer le programme</a></div>`}`
    : `<div><p class="sign-num">${me ? `${esc(l.name)}, tu en es` : `${esc(l.name)} en est`} ${stage ? `à l’étape ${focus.number} sur ${focus.stages}` : 'au bout du programme'}</p>
        <h1 class="h1">${stage ? esc(stage.title) : 'Tout est acquis. Place à l’examen.'}</h1></div>
      ${
        stage || focus.planned.length
          ? `<div class="sign-lists">
        ${focus.planned.length ? `<section><h2>Choisi pour la prochaine sortie</h2>${dest(focus.planned)}</section>` : ''}
        ${focus.rework.length ? `<section><h2>À retravailler${focus.planned.length ? '' : ' d’abord'}</h2>${dest(focus.rework.slice(0, 5))}${focus.rework.length > 5 ? `<p>et ${plural(focus.rework.length - 5, 'autre')}, dans le programme</p>` : ''}</section>` : ''}
        ${focus.next.length ? `<section><h2>${focus.rework.length || focus.planned.length ? 'Puis, dans cette étape' : 'La prochaine fois'}</h2>${dest(focus.next)}</section>` : ''}</div>
      ${after ? `<p>${after}</p>` : ''}`
          : ''
      }
      ${me ? '' : `<div class="row"><a class="btn btn-go" href="#/l/${id}/drive">${icon('play')}${draft?.learner === id ? 'Reprendre la sortie' : 'Démarrer une sortie'}</a><button type="button" class="btn" data-prepare>${icon('spark')}Préparer avec l’IA</button></div>`}`;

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
  const lastRemarks = last ? d.remarks.filter((r) => r.drive === last.id) : [];

  root.innerHTML = `
    <section class="sign"><div class="sign-in">${sign}</div></section>
    ${d.lessons.length ? strip(d) : ''}
    ${plan ? adviceBox(plan, 'La prochaine sortie') : ''}
    <div class="cols">
      <section class="sec"><h2 class="h2">La dernière fois</h2>
        ${
          last
            ? `<p class="muted">${esc(day(last.date))}${[last.minutes && duration(last.minutes), last.km && km(last.km)].filter(Boolean).map((x) => `, ${x}`).join('')}${last.author ? `, avec ${esc(last.author)}` : ''}</p>
            ${last.note ? `<p class="prose" style="white-space:pre-line">${esc(last.note)}</p>` : ''}${lastRemarks.length ? remarksList(lastRemarks, { d, dated: false, tools: false }) : ''}
            <p><a href="#/l/${id}/logbook">Voir tout le carnet</a></p>`
            : `<p>${me ? 'Tes sorties et les remarques de ton parent apparaîtront ici.' : 'Après chaque sortie, tu notes ce qui va et ce qui reste à travailler. Tu retrouves tout ici avant la suivante.'}</p>`
        }</section>
      <section class="sec"><h2 class="h2">Au total</h2>
        <p><b>${stats.acquired}</b> ${stats.acquired > 1 ? 'leçons acquises' : 'leçon acquise'} sur ${stats.lessons}</p>
        <div class="bar" aria-hidden="true"><i style="width:${stats.lessons ? (stats.acquired / stats.lessons) * 100 : 0}%"></i></div>
        <p><b>${km(stats.km)}</b>${l.targetKm ? ` sur ${km(l.targetKm)}` : ''}, en ${plural(stats.drives, 'sortie')}${stats.minutes ? ` et ${duration(stats.minutes)}` : ''}</p>
        ${l.targetKm ? `<div class="bar" aria-hidden="true"><i style="width:${Math.min(100, (stats.km / l.targetKm) * 100)}%"></i></div>` : ''}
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
  const stages = d.lessons.filter((x) => x.depth === 0);
  return `<nav class="strip" aria-label="Avancement par étape"><div class="strip-road">${stages
    .map((s, i) => {
      const leaves = leavesOf(d, s.id);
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
      return () => apply(next);
    },
  });
}
