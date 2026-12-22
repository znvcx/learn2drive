// Rejoindre une famille : l'enfant choisit son identifiant, un autre parent crée son compte.
import { api } from '../api.js';
import { reboot, state } from '../state.js';
import { $, busy, esc, revealBox } from '../ui.js';

export async function render(root, token) {
  const i = await api.get(`/invites/${token}`);
  const child = !!i.learner;
  const enter = () => {
    history.replaceState(null, '', '#/');
    reboot();
  };
  const head = child ? `Bienvenue ${esc(i.learner)}` : 'Rejoindre la famille';
  const from = i.from ? esc(i.from) : 'Ta famille';
  const intro = child ? `${from} t’ouvre ton suivi de conduite : ton programme, ce qui est acquis, et ses remarques.` : `${from} t’invite à suivre ensemble l’apprentissage de vos enfants.`;
  if (state.me) {
    root.innerHTML = `<section class="narrow stack"><h1 class="h1">${head}</h1><p>${intro}</p><div class="panel"><p>Tu es connecté avec le compte de <b>${esc(state.me.user.name)}</b>.${child ? ` Ce lien est pour ${esc(i.learner)} : si ce n’est pas son compte, ouvre-le plutôt sur son appareil.` : ''}</p><div class="row"><button type="button" class="btn btn-main">Continuer avec ce compte</button><a class="btn btn-ghost" href="#/">Annuler</a></div></div></section>`;
    $('.btn-main', root).addEventListener('click', (e) =>
      busy(e.currentTarget, async () => {
        await api.post(`/invites/${token}/accept`);
        enter();
      })
    );
    return;
  }
  root.innerHTML = `<section class="narrow stack"><h1 class="h1">${head}</h1><p>${intro}</p><form class="panel">
    ${child ? '' : '<label class="field"><span>Ton prénom</span><input name="name" maxlength="40" required autocomplete="given-name"></label>'}
    <label class="field"><span>${child ? 'Choisis un identifiant' : 'Adresse e-mail'}</span><input name="login" required autocapitalize="none" spellcheck="false" ${child ? 'autocomplete="username" minlength="3"' : 'type="email" autocomplete="email"'}>${child ? '<small>Ton prénom suivi d’un chiffre, par exemple. Pas besoin d’adresse e-mail.</small>' : ''}</label>
    <label class="field"><span>Choisis un mot de passe</span><input name="password" type="password" required minlength="10" autocomplete="new-password"><small>Dix caractères au moins.</small></label>
    ${revealBox}
    <button class="btn btn-main">${child ? 'Voir mon suivi' : 'Créer mon compte'}</button></form></section>`;
  $('form', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('.btn-main', f), async () => {
      await api.post('/auth/register', { ...Object.fromEntries(new FormData(f)), invite: token });
      enter();
    });
  });
}
