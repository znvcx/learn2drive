// Administration de l'instance : inscriptions, IA partagée, comptes.
import { api } from '../api.js';
import { mountEngines } from '../engines.js';
import { mountTelemetryCard } from '../telemetry.js';
import { reboot, state } from '../state.js';
import { $, agoDate, busy, confirmBox, esc, shareLink, toast } from '../ui.js';

export async function render(root) {
  const { settings: s, users, spent, sso } = await api.get('/admin');
  root.innerHTML = `<h1 class="h1">Administration</h1><div>
    <section class="sec narrow"><h2 class="h2">Réglages</h2><form class="stack">
      <label class="field"><span>Nom de l’application</span><input name="instanceName" maxlength="40" required value="${esc(s.instanceName)}"></label>
      <label class="check"><input type="checkbox" name="registration" ${s.registration ? 'checked' : ''}><span><b>Inscriptions ouvertes</b><br><span class="muted">N’importe qui peut créer sa famille. Fermées, seules les invitations fonctionnent${sso ? ', et les comptes du portail' : ''}.</span></span></label>
      <label class="check"><input type="checkbox" name="shareEngines" ${s.shareEngines ? 'checked' : ''}><span><b>Partager l’IA de l’instance</b><br><span class="muted">Les familles sans clé utilisent celle ci-dessous, dans ces limites.</span></span></label>
      <div class="fields"><label class="field"><span>Demandes par parent et par jour</span><input name="dailyQuota" inputmode="numeric" value="${esc(s.dailyQuota)}"><small>0 : sans limite.</small></label><label class="field"><span>Budget par mois ($)</span><input name="monthlyBudget" inputmode="decimal" value="${esc(s.monthlyBudget)}"><small>0 : sans limite. Dépensé ce mois : ${spent.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $.</small></label></div>
      <div><button class="btn btn-main">Enregistrer</button></div></form></section>
    <section class="sec narrow"><h2 class="h2">IA de l’instance</h2><p class="muted">Clé commune à toutes les familles. Pour la tienne seule, passe plutôt par tes réglages.</p><div data-engines></div></section>
    <section class="sec narrow"><h2 class="h2">Participation</h2><div data-telemetry></div></section>
    <section class="sec"><h2 class="h2">Comptes</h2><ul class="people" data-users></ul></section></div>`;
  const list = $('[data-users]', root);
  const paint = (all) => {
    list.innerHTML = all
      .map(
        (u) => `<li data-user="${esc(u.id)}"><span><b>${esc(u.name)}</b> <span class="muted">${esc(u.login)}</span><br><small class="muted">${u.kind === 'learner' ? 'Enfant' : 'Parent'}${u.family ? `, famille ${u.family}` : ', sans famille'}${u.role === 'admin' ? ', administrateur' : ''}${u.portal ? ', portail' : ''}${u.disabled ? ', suspendu' : ''}${u.lastSeenAt ? `, vu le ${esc(agoDate(u.lastSeenAt))}` : ''}</small></span>
      <span class="row">${u.hasPassword ? '<button type="button" class="btn btn-sm" data-act="reset">Lien de mot de passe</button>' : ''}${u.id === state.me.user.id ? '' : `${u.kind === 'parent' ? `<button type="button" class="btn btn-sm" data-act="role">${u.role === 'admin' ? 'Retirer l’administration' : 'Nommer administrateur'}</button>` : ''}<button type="button" class="btn btn-sm" data-act="disable">${u.disabled ? 'Réactiver' : 'Suspendre'}</button><button type="button" class="btn btn-sm btn-ghost danger" data-act="delete">Supprimer</button>`}</span></li>`
      )
      .join('');
    list.onclick = async (e) => {
      const b = e.target.closest('[data-act]');
      const u = b && all.find((x) => x.id === b.closest('li').dataset.user);
      if (!u) return;
      const act = b.dataset.act;
      if (act === 'delete' && !(await confirmBox(`Supprimer le compte de ${u.name} ?${u.kind === 'parent' ? ' Si c’est le dernier parent, tout le suivi de sa famille part avec.' : ''}`, 'Supprimer'))) return;
      busy(b, async () => {
        if (act === 'reset') return shareLink((await api.post(`/admin/users/${u.id}/reset-link`)).path, 'Nouveau mot de passe', `Transmets ce lien à ${u.name}. Il est valable 48 heures.`);
        const r = act === 'delete' ? await api.del(`/admin/users/${u.id}`) : await api.patch(`/admin/users/${u.id}`, act === 'role' ? { role: u.role === 'admin' ? 'user' : 'admin' } : { disabled: !u.disabled });
        return paint(r.users);
      });
    };
  };
  paint(users);
  $('form', root).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    busy($('.btn-main', f), async () => {
      await api.patch('/admin/settings', { instanceName: f.instanceName.value, registration: f.registration.checked, shareEngines: f.shareEngines.checked, dailyQuota: f.dailyQuota.value, monthlyBudget: f.monthlyBudget.value });
      toast('Réglages enregistrés.');
      reboot();
    });
  });
  mountTelemetryCard($('[data-telemetry]', root));
  await mountEngines($('[data-engines]', root), { base: '/admin/engines', onChange: async () => (state.me = await api.get('/auth/me')) });
}
