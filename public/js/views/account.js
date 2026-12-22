// Réglages : clé d'IA, prénom, affichage, mot de passe, appareils, suppression.
import { api } from '../api.js';
import { store } from '../store.js';
import { mountEngines } from '../engines.js';
import { isParent, reboot, state } from '../state.js';
import { $, agoDate, busy, dialog, esc, plural, revealBox, toast } from '../ui.js';

export async function render(root) {
  const { user: u, ai } = state.me;
  const { sessions } = await api.get('/me/sessions');
  const theme = window.l2dTheme.get();
  root.innerHTML = `<div class="narrow"><h1 class="h1" style="margin-bottom:1.5rem">Réglages</h1>
    ${
      isParent()
        ? `<section class="sec"><h2 class="h2">Assistance par IA</h2><p>Colle ta clé Claude, ChatGPT, Gemini, Mistral ou autre. L’IA range alors ce que tu racontes d’une sortie, prépare la suivante, répond à tes questions et complète le programme. Ta clé sert à tous les parents de ta famille.</p>
      ${ai.available && ai.instance ? `<p class="notice">Une IA partagée est déjà active sur cette instance${ai.quota ? ` : ${ai.quota.used} demandes utilisées sur ${ai.quota.limit} aujourd’hui` : ''}. Ajouter ta clé est facultatif.</p>` : ''}
      <div data-engines></div>${ai.month?.count ? `<p>Ce mois-ci : ${plural(ai.month.count, 'demande')} à l’IA${ai.month.cost ? `, ${ai.month.cost < 0.01 ? 'moins de 0,01' : `environ ${ai.month.cost.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`} $` : ''}. Une demande déjà faite n’est pas payée deux fois.</p>` : ''}<p class="muted small">Ce qui est envoyé : le programme, les niveaux, tes remarques et tes précisions. Le prénom de l’enfant est remplacé par « l’élève ». L’usage est facturé par le fournisseur de la clé.</p></section>
    <section class="sec"><h2 class="h2">Mon prénom</h2><form class="row" data-name><input name="name" maxlength="40" required value="${esc(u.name)}" aria-label="Prénom" style="flex:1 1 12rem;width:auto"><button class="btn">Enregistrer</button></form></section>`
        : ''
    }
    <section class="sec"><h2 class="h2">Affichage</h2><div class="chips" role="radiogroup" aria-label="Thème">${[['auto', 'Comme l’appareil'], ['light', 'Clair'], ['dark', 'Sombre']].map(([k, v]) => `<label><input type="radio" name="theme" value="${k}" ${k === theme ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div></section>
    ${
      u.hasPassword
        ? `<section class="sec"><h2 class="h2">Mot de passe</h2><form class="stack" data-password><input name="login" value="${esc(u.login)}" autocomplete="username" hidden><div class="fields"><label class="field"><span>Actuel</span><input type="password" name="password" required autocomplete="current-password"></label><label class="field"><span>Nouveau</span><input type="password" name="next" required minlength="10" autocomplete="new-password"><small>Dix caractères au moins.</small></label></div>${revealBox}<div><button class="btn">Changer</button></div></form></section>`
        : '<section class="sec"><h2 class="h2">Connexion</h2><p>Tu te connectes par le portail : ton mot de passe se change là-bas.</p></section>'
    }
    <section class="sec"><h2 class="h2">Appareils connectés</h2><ul class="people">${sessions.map((s) => `<li><span>${esc(s.device)}${s.here ? ' <b>(ici)</b>' : ''}</span><small class="muted">${esc(agoDate(s.usedAt))}</small></li>`).join('')}</ul>${sessions.length > 1 ? '<div><button type="button" class="btn" data-close-others>Déconnecter les autres</button></div>' : ''}</section>
    ${isParent() ? '<section class="sec"><h2 class="h2">Supprimer mon compte</h2><p class="muted">Si tu es le seul parent, tout le suivi de la famille et les accès des enfants partent avec.</p><div><button type="button" class="btn btn-danger" data-delete>Supprimer mon compte</button></div></section>' : ''}</div>`;

  root.addEventListener('change', (e) => e.target.name === 'theme' && window.l2dTheme.set(e.target.value));
  $('[data-password]', root)?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('button', f), async () => {
      await api.post('/me/password', { password: f.password.value, next: f.next.value });
      f.password.value = '';
      f.next.value = '';
      toast('Mot de passe changé. Les autres appareils sont déconnectés.');
    });
  });
  $('[data-close-others]', root)?.addEventListener('click', (e) =>
    busy(e.currentTarget, async () => {
      const { closed } = await api.del('/me/sessions');
      toast(`${plural(closed, 'appareil déconnecté', 'appareils déconnectés')}.`);
      window.dispatchEvent(new CustomEvent('l2d:refresh'));
    })
  );
  if (!isParent()) return;
  await mountEngines($('[data-engines]', root), {
    base: '/me/engines',
    onChange: async () => (state.me = await api.get('/auth/me')),
  });
  $('[data-name]', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('button', f), async () => {
      await api.patch('/me', { name: f.name.value });
      toast('Prénom enregistré.');
      reboot();
    });
  });
  $('[data-delete]', root).addEventListener('click', () => {
    const box = dialog(`<h2 class="h2">Supprimer mon compte</h2><p>C’est définitif.</p><form class="stack">${u.hasPassword ? '<label class="field"><span>Ton mot de passe</span><input type="password" name="password" required autocomplete="current-password"></label>' : '<label class="check"><input type="checkbox" name="confirm" required><span>Oui, supprimer mon compte</span></label>'}<button class="btn btn-danger">Supprimer définitivement</button></form>`, 'Supprimer mon compte');
    $('form', box).addEventListener('submit', (e) => {
      e.preventDefault();
      const f = e.currentTarget;
      busy($('.btn-danger', f), async () => {
        await api.del('/me', { password: f.password?.value, confirm: true });
        box.close();
        store.clear();
        location.hash = '#/';
        reboot();
      });
    });
  });
}
