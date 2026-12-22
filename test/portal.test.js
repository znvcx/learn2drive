// Comme derrière YunoHost : sous-dossier, code d'installation et connexion par le portail.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, token } from './helpers.mjs';

let app;
before(async () => {
  app = await startApp({ BASE_PATH: '/learn2drive', SETUP_CODE: 'CodeInstall42', SECURE_COOKIES: 'true', SSO_HEADER: 'ynh_user', SSO_EMAIL_HEADER: 'ynh_user_email', SSO_NAME_HEADER: 'ynh_user_fullname', SSO_ADMINS: 'camille' });
});
after(() => app.stop());

const portal = (user) => ({ 'x-learn2drive': '1', ynh_user: user, ynh_user_email: `${user}@exemple.org`, ynh_user_fullname: user });

test('portail : compte créé à la première visite, puis famille et invitation', async () => {
  const res = await fetch(`${app.base}/api/auth/me`, { headers: portal('camille') });
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /Path=\/learn2drive/);
  assert.match(cookie, /Secure/);
  const camille = app.browser();
  const me = (await camille.call('GET', '/auth/me', undefined, portal('camille'))).data;
  assert.equal(me.user.role, 'admin');
  assert.equal(me.user.hasFamily, false);
  assert.equal((await camille.call('POST', '/learners', { name: 'Noa' }, portal('camille'))).status, 409);
  await camille.call('POST', '/family', {}, portal('camille'));
  const l = (await camille.call('POST', '/learners', { name: 'Noa' }, portal('camille'))).data.learner.id;
  const { path } = (await camille.call('POST', '/family/invites', { learner: l }, portal('camille'))).data;

  const noa = app.browser();
  assert.equal((await noa.call('GET', '/auth/me', undefined, portal('noa'))).data.user.role, 'user');
  assert.equal((await noa.call('POST', `/invites/${token(path)}/accept`, {}, portal('noa'))).data.user.kind, 'learner');
  assert.equal((await noa.call('GET', `/learners/${l}`, undefined, portal('noa'))).status, 200);
  assert.equal((await noa.call('PATCH', `/learners/${l}`, { name: 'X' }, portal('noa'))).status, 403);
  // Déconnectée du portail : la session se ferme aussi.
  assert.equal((await noa.call('GET', '/auth/me')).status, 401);
});

test('code d’installation : faux refusé', async () => {
  const r = await app.browser().call('POST', '/auth/register', { name: 'A', login: 'a@exemple.org', password: 'trois mots sans lien 42', setupCode: 'faux' });
  assert.equal(r.status, 403);
});

test('l’interface n’utilise que des adresses relatives', async () => {
  const html = await (await fetch(`${app.base}/`)).text();
  assert.deepEqual(html.match(/(?:src|href)="\/(?!\/)[^"]*"/g), null);
});
