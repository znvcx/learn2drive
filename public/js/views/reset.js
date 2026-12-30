// Choisir un nouveau mot de passe depuis le lien transmis par un parent ou un administrateur.
import { api } from '../api.js';
import { pendingLoss } from '../outbox.js';
import { reboot, state } from '../state.js';
import { $, busy, confirmBox, esc, revealBox } from '../ui.js';

export async function render(root, token) {
  const { name, login } = await api.get(`/auth/reset/${token}`);
  const other = state.me && state.me.user.login !== login;
  const lost = pendingLoss();
  const warning = other
    ? `<p class="notice">Tu es connecté avec le compte de <b>${esc(state.me.user.name)}</b>. Valider te connectera au compte de <b>${esc(name)}</b>${lost.length ? ` et effacera ce qui est en attente sur cet appareil (${esc(lost.join(' '))})` : ''}.</p>`
    : lost.length
      ? `<p class="notice">${esc(lost.join(' '))}</p>`
      : '';
  root.innerHTML = `<section class="narrow stack"><h1 class="h1">Nouveau mot de passe</h1>
    <form class="panel"><p>Bonjour ${esc(name)}. Choisis le nouveau mot de passe de ton compte « ${esc(login)} ».</p>
      ${warning}
      <input name="login" value="${esc(login)}" autocomplete="username" hidden>
      <label class="field"><span>Nouveau mot de passe</span><input name="password" type="password" minlength="10" required autocomplete="new-password"><small>Dix caractères au moins.</small></label>
      ${revealBox}
      <button class="btn btn-main">Enregistrer et me connecter</button></form></section>`;
  $('form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    if (other || lost.length) {
      const msg = other
        ? `${lost.length ? `${lost.join(' ')} ` : ''}Tu es connecté avec le compte de ${state.me.user.name}. Continuer te connecte au compte de ${name}${lost.length ? ' et efface ces données sur cet appareil' : ''}.`
        : `${lost.join(' ')} Continuer peut effacer ces données sur cet appareil si ce n’est pas le même compte.`;
      if (!(await confirmBox(msg, 'Continuer'))) return;
    }
    busy($('button', f), async () => {
      await api.post('/auth/reset', { token, password: f.password.value });
      history.replaceState(null, '', '#/');
      reboot();
    });
  });
}
