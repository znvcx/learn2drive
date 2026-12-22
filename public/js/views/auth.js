// Connexion et création de compte.
import { api } from '../api.js';
import { reboot, state } from '../state.js';
import { scene } from '../scene.js';
import { $, busy, glyph, revealBox } from '../ui.js';

let mode = null;

export async function render(root) {
  const { setup, registration } = state.about;
  const canRegister = registration || setup;
  mode ??= setup ? 'register' : 'login';
  const up = mode === 'register' && canRegister;
  root.innerHTML = `${scene(`<div class="welcome"><section class="sign gantry"><div class="sign-in pitch"><h1 class="h1">Apprendre à conduire en famille</h1>
      <p>Tu accompagnes ton enfant au volant. Ici, tu sais toujours quoi lui apprendre, ce qui reste à retravailler et quelle étape vient ensuite.</p>
      <ul class="lines"><li>${glyph('acquired', false)}Régler le siège et le volant</li><li>${glyph('rework', false)}Trouver le point de patinage</li><li>${glyph('progress', false)}Démarrer en côte</li><li>${glyph('todo', false)}Ronds-points</li></ul></div></section>
    <form class="panel"><h2 class="h2">${up ? (setup?.firstUser ? 'Créer le premier compte' : 'Créer un compte parent') : 'Se connecter'}</h2>
      ${up ? '<label class="field"><span>Ton prénom</span><input name="name" maxlength="40" required autocomplete="given-name"></label>' : ''}
      <label class="field"><span>${up ? 'Adresse e-mail' : 'E-mail ou identifiant'}</span><input name="login" ${up ? 'type="email" autocomplete="email"' : 'autocomplete="username"'} required autocapitalize="none" spellcheck="false"></label>
      <label class="field"><span>Mot de passe</span><input name="password" type="password" required ${up ? 'minlength="10" autocomplete="new-password"' : 'autocomplete="current-password"'}>${up ? '<small>Dix caractères au moins. Trois ou quatre mots sans lien font très bien l’affaire.</small>' : ''}</label>
      ${revealBox}
      ${up && setup?.codeRequired ? `<label class="field"><span>Code d’installation</span><input name="setupCode" autocomplete="off" ${registration ? '' : 'required'}><small>Il a été affiché à la fin de l’installation et donne accès à l’administration.</small></label>` : ''}
      ${up && setup && !setup.codeRequired && setup.firstUser ? '<p class="muted">Ce premier compte administre l’application.</p>' : ''}
      <button class="btn btn-main">${up ? 'Créer mon compte' : 'Se connecter'}</button>
      ${canRegister ? `<p>${up ? 'Déjà un compte ?' : 'Pas encore de compte ?'} <button type="button" class="link" data-switch>${up ? 'Se connecter' : 'Créer un compte parent'}</button></p>` : ''}
      <p class="muted small">${up ? 'Les enfants n’ont pas besoin de s’inscrire ici : tu leur donnes un accès depuis l’application.' : 'Mot de passe oublié ? Un enfant demande un lien à son parent, un parent à la personne qui gère l’application.'}</p></form></div>`, { arrive: !root.children.length, ahead: [1, 2, 3] })}`;
  $('[data-switch]', root)?.addEventListener('click', () => {
    mode = up ? 'login' : 'register';
    render(root);
    $('input', root).focus();
  });
  $('form', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('.btn-main', f), async () => {
      await api.post(up ? '/auth/register' : '/auth/login', Object.fromEntries(new FormData(f)));
      mode = null;
      reboot();
    });
  });
}
