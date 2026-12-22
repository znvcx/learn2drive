// Accueil : premier enfant à ajouter, choix de l'enfant, ou directement son suivi quand il n'y en a qu'un.
import { api } from '../api.js';
import { store } from '../store.js';
import { state, isParent, learnerInfo, loadHome, reboot, setDetail } from '../state.js';
import { $, busy, daysTo, de, esc, icon, plural, toast } from '../ui.js';
import { learnerFields, refresh } from '../learner.js';
import { firstTime, scene } from '../scene.js';
import * as todayView from './today.js';

export async function render(root) {
  if (!state.me.user.hasFamily) return noFamily(root);
  await loadHome();
  if (!isParent()) return state.learners[0] ? todayView.render(root, state.learners[0].id) : void (root.innerHTML = '<section class="empty"><h1 class="h1">Aucun suivi à afficher</h1><p>Demande à ton parent un nouveau lien d’accès.</p></section>');
  if (!state.learners.length) return first(root);
  if (state.learners.length === 1) return todayView.render(root, state.learners[0].id);
  const started = learnerInfo(store.get('draft')?.learner);
  root.innerHTML = `${scene(`<h1 class="h1 on-sky">Qui prend le volant ?</h1><div class="kids">${state.learners.map(card).join('')}</div>`, { arrive: firstTime('home') })}
    ${started ? `<p class="notice">La sortie ${esc(de(started.name))} n’est pas enregistrée. <a href="#/l/${esc(started.id)}/drive">Reprendre la sortie</a></p>` : ''}
    <div><button type="button" class="btn" data-add>${icon('plus')}Ajouter un enfant</button></div>`;
  $('[data-add]', root).addEventListener('click', () => first(root, true));
  return undefined;
}

const card = (l) => `<a class="sign gantry" href="#/l/${esc(l.id)}"><span class="sign-in"><span class="h1">${esc(l.name)}</span>
  <span><b>${l.focus.stage ? `Étape ${l.focus.number} sur ${l.focus.stages}` : l.stats.lessons ? 'Programme terminé' : 'Programme à créer'}</b>${l.focus.stage ? `<br>${esc(l.focus.stage)}` : ''}</span>
  <span>${l.focus.rework ? plural(l.focus.rework, 'point à retravailler', 'points à retravailler') : l.stats.drives ? 'Rien à retravailler' : 'Pas encore de sortie'}${l.lastDrive ? `<br>Dernière sortie ${ago(l.lastDrive)}` : ''}</span></span></a>`;
const ago = (d) => {
  const n = -daysTo(d);
  return n <= 0 ? 'aujourd’hui' : n === 1 ? 'hier' : `il y a ${n} jours`;
};

function noFamily(root) {
  root.innerHTML = `<section class="empty"><h1 class="h1">Bienvenue ${esc(state.me.user.name)}</h1>
    <p>Tu es parent et tu veux suivre l’apprentissage de tes enfants ? Crée ta famille.</p>
    <button type="button" class="btn btn-main">Créer ma famille</button>
    <p class="muted">Quelqu’un de ta famille utilise déjà l’application ? Ouvre plutôt le lien d’invitation qu’il ou elle t’a envoyé.</p></section>`;
  $('button', root).addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      await api.post('/family');
      reboot();
    })
  );
}

function first(root, again = false) {
  root.innerHTML = `<section class="narrow stack"><h1 class="h1">${again ? 'Ajouter un enfant' : 'Qui apprend à conduire ?'}</h1>
    <form class="panel">${learnerFields()}
      <label class="field"><span>Programme de départ</span><select name="plan">
        <option value="builtin">Programme complet (11 étapes)</option>
        ${state.learners.map((l) => `<option value="${esc(l.id)}">Le même programme que ${esc(l.name)}</option>`).join('')}
        <option value="empty">Programme vide, à écrire ou à demander à l’IA</option></select>
        <small>Le programme complet va du réglage du siège à l’examen blanc. Tu pourras tout modifier.</small></label>
      <div class="row"><button class="btn btn-main">Commencer</button>${again ? '<button type="button" class="btn btn-ghost" data-cancel>Annuler</button>' : ''}</div></form></section>`;
  const form = $('form', root);
  form.name.focus();
  $('[data-cancel]', form)?.addEventListener('click', refresh);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy($('.btn-main', form), async () => {
      const d = setDetail(await api.post('/learners', Object.fromEntries(new FormData(form))));
      await loadHome();
      store.set('learner', d.learner.id);
      toast(`C’est prêt pour ${d.learner.name}.`);
      location.hash = `#/l/${d.learner.id}`;
    });
  });
}
export const addLearner = first;
