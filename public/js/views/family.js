// Famille : les enfants et leur accès en lecture seule, les parents.
import { api } from '../api.js';
import { state, loadHome } from '../state.js';
import { $, busy, confirmBox, de, esc, icon, shareLink, toast } from '../ui.js';
import { refresh } from '../learner.js';
import { addLearner } from './home.js';

export async function render(root) {
  await loadHome();
  const kidAccount = (l) => state.members.find((m) => m.learner === l.id);
  const parents = state.members.filter((m) => m.kind === 'parent');
  root.innerHTML = `<h1 class="h1">Famille et accès</h1>
    <section class="sec narrow"><h2 class="h2">Les enfants</h2><p class="muted">Avec son accès, un enfant voit son programme, son avancement et tes remarques. Il ne peut rien modifier.</p>
      <ul class="people">${state.learners
        .map((l) => {
          const a = kidAccount(l);
          return `<li data-learner="${esc(l.id)}" ${a ? `data-member="${esc(a.id)}"` : ''}><span><b><a href="#/l/${esc(l.id)}">${esc(l.name)}</a></b><br><small class="muted">${a ? `Se connecte avec « ${esc(a.login)} »` : 'Pas encore d’accès'}</small></span><span class="row">${
            a ? `${a.portal ? '' : '<button type="button" class="btn btn-sm" data-reset>Mot de passe oublié</button>'}<button type="button" class="btn btn-sm btn-ghost danger" data-remove>Retirer l’accès</button>` : `<button type="button" class="btn btn-sm btn-main" data-invite>Donner un accès</button>`
          }</span></li>`;
        })
        .join('')}</ul>
      <div><button type="button" class="btn" data-add>${icon('plus')}Ajouter un enfant</button></div></section>
    <section class="sec narrow"><h2 class="h2">Les parents</h2><p class="muted">Chaque parent a son compte. Tous peuvent modifier le programme et noter des sorties.</p>
      <ul class="people">${parents.map((m) => `<li data-member="${esc(m.id)}"><span><b>${esc(m.name)}</b>${m.id === state.me.user.id ? ' (toi)' : ''}<br><small class="muted">${esc(m.login)}</small></span>${m.id === state.me.user.id ? '' : '<button type="button" class="btn btn-sm btn-ghost danger" data-remove>Retirer</button>'}</li>`).join('')}</ul>
      <div><button type="button" class="btn" data-invite>${icon('plus')}Inviter un autre parent</button></div></section>`;
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const li = b.closest('li');
    const l = state.learners.find((x) => x.id === li?.dataset.learner);
    const m = state.members.find((x) => x.id === li?.dataset.member);
    if (b.dataset.add !== undefined) addLearner(root, true);
    if (b.dataset.invite !== undefined)
      busy(b, async () => {
        const i = await api.post('/family/invites', { learner: l?.id });
        shareLink(i.path, l ? `Accès ${de(l.name)}` : 'Inviter un autre parent', `${l ? `Envoie ce lien à ${l.name}, ou ouvre-le sur son téléphone. Il lui suffit de choisir un identifiant et un mot de passe.` : 'Envoie ce lien à l’autre parent. Il créera son propre compte dans ta famille.'} Il sert une seule fois et reste valable ${i.days} jours.`);
      });
    if (b.dataset.reset !== undefined)
      busy(b, async () => {
        const r = await api.post(`/family/members/${m.id}/reset-link`);
        shareLink(r.path, 'Nouveau mot de passe', `Envoie ce lien à ${m.name} pour choisir un nouveau mot de passe. Il est valable 48 heures.`);
      });
    if (b.dataset.remove !== undefined && (await confirmBox(m.kind === 'learner' ? `Retirer l’accès de ${m.name} ? Son suivi reste, seul son compte est supprimé.` : `Retirer ${m.name} de la famille ? Son compte reste, mais ne verra plus rien ici.`, 'Retirer')))
      busy(b, async () => {
        await api.del(`/family/members/${m.id}`);
        toast('Accès retiré.');
        refresh();
      });
  });
}
