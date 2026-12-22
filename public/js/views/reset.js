// Choisir un nouveau mot de passe depuis le lien transmis par un parent ou un administrateur.
import { api } from '../api.js';
import { reboot } from '../state.js';
import { $, busy, esc, revealBox } from '../ui.js';

export async function render(root, token) {
  const { name, login } = await api.get(`/auth/reset/${token}`);
  root.innerHTML = `<section class="narrow stack"><h1 class="h1">Nouveau mot de passe</h1>
    <form class="panel"><p>Bonjour ${esc(name)}. Choisis le nouveau mot de passe de ton compte « ${esc(login)} ».</p>
      <input name="login" value="${esc(login)}" autocomplete="username" hidden>
      <label class="field"><span>Nouveau mot de passe</span><input name="password" type="password" minlength="10" required autocomplete="new-password"><small>Dix caractères au moins.</small></label>
      ${revealBox}
      <button class="btn btn-main">Enregistrer et me connecter</button></form></section>`;
  $('form', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('button', f), async () => {
      await api.post('/auth/reset', { token, password: f.password.value });
      history.replaceState(null, '', '#/');
      reboot();
    });
  });
}
