// De bout en bout : vrai serveur, vraie base, faux moteur IA.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { startApp, token } from './helpers.mjs';

let app;
let camille; // parent, administratrice
let noa; // enfant de Camille
let id; // suivi de Noa
const leaf = (d, title) => d.lessons.find((l) => l.title === title);

before(async () => {
  app = await startApp();
  camille = await app.parent('Camille');
  id = (await camille.post('/learners', { name: 'Noa', country: 'ch', gearbox: 'manual' })).learner.id;
  const { path } = await camille.post('/family/invites', { learner: id });
  noa = app.browser();
  await noa.post('/auth/register', { login: 'noa', password: 'un mot de passe long', invite: token(path) });
});
after(() => app.stop());

test('programme intégré : onze étapes, adapté à la boîte et au pays', async () => {
  const d = await camille.get(`/learners/${id}`);
  assert.equal(d.lessons.filter((l) => l.depth === 0).length, 11);
  assert.ok(leaf(d, 'Trouver le point de patinage'));
  assert.ok(!leaf(d, 'Découvrir la boîte automatique'));
  assert.match(leaf(d, 'Voies rapides et autoroute').goal, /En Suisse/);
  assert.equal(d.focus.number, 1);
  assert.equal(d.focus.next.length, 3);
  const auto = await camille.post('/learners', { name: 'Lou', country: 'fr', gearbox: 'auto' });
  assert.ok(leaf(auto, 'Découvrir la boîte automatique'));
  assert.ok(!leaf(auto, 'Trouver le point de patinage'));
  assert.equal(auto.learner.targetKm, 3000);
  await camille.del(`/learners/${auto.learner.id}`);
});

test('enfant : voit tout son suivi, ne modifie rien', async () => {
  const d = await noa.get(`/learners/${id}`);
  const lesson = d.lessons[1].id;
  assert.equal(d.learner.name, 'Noa');
  assert.equal((await noa.get('/home')).learners.length, 1);
  assert.equal((await noa.get('/home')).members.length, 0);
  const writeChecks = [
    ['PATCH', `/learners/${id}`, { name: 'X' }],
    ['DELETE', `/learners/${id}`],
    ['POST', '/learners', { name: 'X' }],
    ['POST', `/learners/${id}/plan`, { builtin: true }],
    ['POST', `/learners/${id}/lessons`, { title: 'X' }],
    ['POST', `/learners/${id}/lessons/batch`, { lessons: [{ title: 'X' }] }],
    ['PATCH', `/lessons/${lesson}`, { title: 'X' }],
    ['DELETE', `/lessons/${lesson}`],
    ['POST', `/lessons/${lesson}/move`, { dir: 'down' }],
    ['POST', `/lessons/${lesson}/plan`, { on: true }],
    ['POST', `/learners/${id}/drives`, { km: 5 }],
    ['PATCH', `/drives/${randomUUID()}`, { km: 5 }],
    ['DELETE', `/drives/${randomUUID()}`],
    ['POST', `/learners/${id}/ai/plan`, {}],
    ['POST', `/learners/${id}/ai/improve`, {}],
    ['POST', `/learners/${id}/ai/outing`, {}],
    ['POST', `/lessons/${lesson}/ai/detail`, {}],
    ['POST', `/lessons/${lesson}/ai/advice`, {}],
    ['POST', `/learners/${id}/ai/debrief`, { story: 'x' }],
    ['POST', `/learners/${id}/ai/ask`, { wish: 'x' }],
    ['DELETE', `/advice/${randomUUID()}`],
    ['POST', '/family/invites', {}],
    ['DELETE', `/family/members/${randomUUID()}`],
    ['POST', `/family/members/${randomUUID()}/reset-link`, {}],
    ['POST', '/family', {}],
  ];
  // Vérifie que toutes les routes d'écriture réservées aux parents sont bien couvertes.
  const routeFiles = ['src/routes/family.js', 'src/routes/family/members.js', 'src/routes/family/learners.js', 'src/routes/family/drives.js', 'src/routes/family/ai.js'];
  const normalize = (p) => p.replace(/\/:id(?=\/|$)/g, '/:id').replace(/\/[0-9a-f-]{8,}(?=\/|$)/gi, '/:id');
  const tested = new Set(writeChecks.map(([m, u]) => `${m} ${normalize(u)}`));
  for (const file of routeFiles) {
    const src = fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/router\.(post|patch|put|delete)\('([^']+)'/g)) {
      const key = `${m[1].toUpperCase()} ${m[2]}`;
      assert.ok(tested.has(key), `Route d’écriture non testée en lecture seule : ${key} (${file})`);
    }
  }
  for (const [method, url, body] of [
    ...writeChecks,
    ['GET', '/me/engines'],
    ['PATCH', '/me', { name: 'X' }],
    ['DELETE', '/me', { password: 'un mot de passe long' }],
    ['GET', '/admin'],
  ]) {
    assert.equal((await noa.call(method, url, body)).status, 403, `${method} ${url}`);
  }
  assert.deepEqual(await noa.get(`/learners/${id}`), d);
});

test('une autre famille ne voit ni ne modifie rien', async () => {
  const other = await app.parent('Alex');
  const d = await camille.get(`/learners/${id}`);
  assert.equal((await other.call('GET', `/learners/${id}`)).status, 404);
  assert.equal((await other.call('GET', `/learners/${id}/drives.csv`)).status, 404);
  assert.equal((await other.call('PATCH', `/lessons/${d.lessons[0].id}`, { title: 'X' })).status, 404);
  assert.equal((await other.call('POST', `/lessons/${d.lessons[1].id}/plan`, { on: true })).status, 404);
  assert.equal((await other.call('POST', '/learners', { name: 'Copie', plan: id })).status, 404);
  assert.equal((await other.call('POST', '/family/invites', { learner: id })).status, 404);
  assert.equal((await other.call('GET', '/admin')).status, 403);
  assert.equal((await app.browser().call('GET', '/home')).status, 401);
});

test('requête sans en-tête de protection : refusée', async () => {
  assert.equal((await camille.call('PATCH', `/learners/${id}`, { name: 'X' }, {})).status, 403);
});

test('une sortie met à jour les niveaux, et ne se note qu’une fois', async () => {
  let d = await camille.get(`/learners/${id}`);
  const [a, b] = [leaf(d, 'Régler le siège et le volant'), leaf(d, 'Utiliser les commandes sans regarder')];
  const drive = { id: randomUUID(), date: '2026-01-10', minutes: 40, km: '12,5', tags: ['parking', 'inconnu'], note: 'Bon début', remarks: [{ lesson: a.id, level: 'acquired' }, { lesson: b.id, level: 'rework', text: 'Cherche les essuie-glaces' }] };
  await camille.post(`/learners/${id}/drives`, drive);
  d = await camille.post(`/learners/${id}/drives`, drive);
  assert.equal(d.drives.length, 1);
  assert.deepEqual(d.drives[0].tags, ['parking']);
  assert.equal(d.stats.km, 12.5);
  assert.deepEqual(d.focus.rework, [b.id]);
  assert.equal(leaf(d, a.title).level, 'acquired');
  assert.ok(!d.focus.next.includes(a.id));
  // L'enfant lit la remarque.
  assert.ok((await noa.get(`/learners/${id}`)).remarks.some((r) => r.text === 'Cherche les essuie-glaces'));

  // Une remarque plus récente l'emporte ; supprimée, l'ancienne revient.
  d = await camille.post(`/lessons/${b.id}/remarks`, { level: 'acquired', date: '2026-01-12' });
  assert.equal(leaf(d, b.title).level, 'acquired');
  d = await camille.del(`/remarks/${d.remarks[0].id}`);
  assert.equal(leaf(d, b.title).level, 'rework');

  assert.equal((await camille.call('POST', `/learners/${id}/drives`, { date: '2099-01-01' })).status, 400);
  assert.equal((await camille.call('POST', `/learners/${id}/drives`, { date: '2026-02-31' })).status, 400);
  assert.equal((await camille.call('POST', `/learners/${id}/drives`, { km: -4 })).status, 400);

  const csv = await camille.call('GET', `/learners/${id}/drives.csv`);
  assert.match(csv.text, /"12,5"/);
  d = await camille.del(`/drives/${drive.id}`);
  assert.equal(leaf(d, a.title).level, 'todo');
});

test('leçon choisie pour la prochaine sortie : en tête, puis retirée une fois travaillée', async () => {
  let d = await camille.post('/learners', { name: 'Test' });
  const t = d.learner.id;
  const [a, b] = [leaf(d, 'Régler le siège et le volant'), leaf(d, 'Ronds-points')];
  await camille.post(`/lessons/${a.id}/remarks`, { level: 'rework' });
  await camille.post(`/lessons/${a.id}/plan`, { on: true });
  d = await camille.post(`/lessons/${b.id}/plan`, { on: true });
  assert.deepEqual(d.focus.planned, [a.id, b.id]);
  assert.ok(!d.focus.rework.includes(a.id) && !d.focus.next.includes(a.id), 'jamais deux fois');
  assert.equal((await camille.get('/home')).learners.find((l) => l.id === t).focus.rework, 1);
  // Une leçon gardée mais pas travaillée reste choisie.
  d = await camille.post(`/learners/${t}/drives`, { tags: ['voie_rapide'], remarks: [{ lesson: a.id, level: 'acquired' }, { lesson: b.id }] });
  assert.deepEqual(d.focus.planned, [b.id]);
  assert.match((await camille.call('GET', `/learners/${t}/drives.csv`)).text, /"voie rapide"/);
  d = await camille.post(`/lessons/${b.id}/plan`, { on: false });
  assert.deepEqual(d.focus.planned, []);
  await camille.del(`/learners/${t}`);
});

test('étape terminée : la suivante devient l’étape en cours', async () => {
  let d = await camille.get(`/learners/${id}`);
  const stage = d.lessons[0];
  for (const l of d.lessons.filter((x) => x.stage === stage.id && x.leaf)) d = await camille.post(`/lessons/${l.id}/remarks`, { level: 'acquired' });
  assert.equal(d.focus.number, 2);
});

test('leçons : ajouter, ranger, déplacer, supprimer, trois niveaux au plus', async () => {
  let d = await camille.post(`/learners/${id}/lessons`, { title: 'Étape à moi' });
  const top = d.created;
  d = await camille.post(`/learners/${id}/lessons`, { title: 'Leçon', parent: top });
  const mid = d.created;
  d = await camille.post(`/learners/${id}/lessons`, { title: 'Sous-leçon', parent: mid });
  const low = d.created;
  assert.equal(d.lessons.find((l) => l.id === low).depth, 2);
  assert.equal((await camille.call('POST', `/learners/${id}/lessons`, { title: 'Trop bas', parent: low })).status, 400);
  assert.equal((await camille.call('POST', `/lessons/${top}/move`, { parent: low })).status, 400);
  assert.equal((await camille.call('POST', `/lessons/${top}/move`, { parent: d.lessons[0].id })).status, 400);
  assert.equal((await camille.call('POST', `/learners/${id}/lessons`, { title: ' ' })).status, 400);
  assert.equal((await camille.call('POST', `/learners/${id}/lessons`, { title: 'Étape', lessons: [null] })).status, 400);
  d = await camille.post(`/lessons/${top}/move`, { dir: 'up' });
  const stages = d.lessons.filter((l) => l.depth === 0);
  assert.equal(stages.at(-2).id, top);
  d = await camille.post(`/lessons/${low}/move`, { parent: top });
  assert.equal(d.lessons.find((l) => l.id === low).depth, 1);
  await camille.post(`/lessons/${mid}/remarks`, { text: 'À garder' });
  d = await camille.del(`/lessons/${top}`);
  assert.ok(!d.lessons.some((l) => [top, mid, low].includes(l.id)));
  // La remarque survit à la leçon, avec son titre.
  assert.ok(d.remarks.some((r) => r.text === 'À garder' && r.title === 'Leçon' && r.lesson === null));
});

test('copier le programme d’un frère ou d’une sœur, sans ses résultats', async () => {
  const d = await camille.post('/learners', { name: 'Zoé', plan: id });
  assert.equal(d.lessons.length, (await camille.get(`/learners/${id}`)).lessons.length);
  assert.ok(d.lessons.every((l) => l.level === 'todo'));
  await camille.del(`/learners/${d.learner.id}`);
});

test('élève : ajouter, modifier et supprimer son ressenti sans changer le niveau officiel', async () => {
  // L'enfant ne peut pas modifier ni supprimer une remarque du parent, mais peut écrire son propre ressenti.
  const d = await camille.get(`/learners/${id}`);
  const l = leaf(d, 'Régler le siège et le volant');
  await camille.post(`/lessons/${l.id}/remarks`, { level: 'rework', text: 'Encore hésitant' });
  const afterParent = await camille.get(`/learners/${id}`);
  const parentRemark = afterParent.remarks.find((r) => r.lesson === l.id && r.authorKind === 'parent');
  assert.equal((await noa.call('PATCH', `/remarks/${parentRemark.id}`, { text: 'Modifié' })).status, 403);
  assert.equal((await noa.call('DELETE', `/remarks/${parentRemark.id}`)).status, 403);

  const afterLearner = await noa.post(`/lessons/${l.id}/remarks`, { level: 'acquired', text: 'Je me sens prêt' });
  assert.equal(leaf(afterLearner, l.title).level, 'rework', 'le ressenti de l’élève ne change pas le niveau officiel');
  const learnerRemark = afterLearner.remarks.find((r) => r.authorKind === 'learner');
  assert.equal(learnerRemark.level, 'acquired');
  assert.equal(learnerRemark.text, 'Je me sens prêt');

  // L'élève peut modifier son propre commentaire ; le parent ne peut pas le réécrire mais peut le supprimer.
  const edited = await noa.patch(`/remarks/${learnerRemark.id}`, { level: 'progress', text: 'Presque prêt' });
  assert.equal(edited.remarks.find((r) => r.id === learnerRemark.id).text, 'Presque prêt');
  assert.equal(leaf(edited, l.title).level, 'rework');
  assert.equal((await camille.call('PATCH', `/remarks/${learnerRemark.id}`, { text: 'Réécrit' })).status, 403);

  // L'élève peut commenter une sortie.
  const drive = { id: randomUUID(), date: '2026-01-11', minutes: 20, km: 5, note: 'Sortie calme' };
  await camille.post(`/learners/${id}/drives`, drive);
  const withDriveComment = await noa.post(`/drives/${drive.id}/remarks`, { text: 'Bonne sortie, j’ai aimé le parking' });
  const driveComment = withDriveComment.remarks.find((r) => r.drive === drive.id && r.authorKind === 'learner');
  assert.ok(driveComment);
  assert.equal((await noa.call('POST', `/drives/${drive.id}/remarks`, { text: '   ' })).status, 400);

  // Une autre famille ne peut ni commenter ni toucher aux commentaires.
  const other = await app.parent('Robin');
  assert.equal((await other.call('POST', `/lessons/${l.id}/remarks`, { text: 'Intrusion' })).status, 404);
  assert.equal((await other.call('POST', `/drives/${drive.id}/remarks`, { text: 'Intrusion' })).status, 404);
  assert.equal((await other.call('DELETE', `/remarks/${learnerRemark.id}`)).status, 404);

  // L'élève supprime son commentaire sur la leçon ; le parent peut supprimer celui de la sortie.
  await noa.del(`/remarks/${learnerRemark.id}`);
  await camille.del(`/remarks/${driveComment.id}`);
  await camille.del(`/drives/${drive.id}`);
  await camille.del(`/remarks/${parentRemark.id}`);
});

test('IA : sans clé, le message dit quoi faire', async () => {
  const r = await camille.call('POST', `/learners/${id}/ai/plan`, {});
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Réglages/);
});

test('IA : programme, compléments, sous-leçons et conseils', async () => {
  const eng = await camille.post('/me/engines', { provider: 'openai_compatible', baseUrl: app.llm.url, model: 'faux', apiKey: 'cle-secrete-123456', priceIn: '0,15', priceOut: '0,60' });
  assert.ok(!JSON.stringify(await camille.get('/me/engines')).includes('cle-secrete'));
  assert.equal(eng.keyHint, '…3456');
  assert.deepEqual(eng.price, { input: 0.15, output: 0.6, source: 'custom' });
  const cleared = await camille.patch(`/me/engines/${eng.id}`, { priceIn: '   ', priceOut: '   ' });
  assert.equal(cleared.price, null);

  const eng2 = await camille.post('/me/engines', { provider: 'openai_compatible', baseUrl: app.llm.url, model: 'faux-2', isDefault: true });
  assert.equal(eng2.isDefault, true);
  assert.deepEqual((await camille.get('/me/engines')).engines.map((e) => e.isDefault), [true, false]);
  await camille.del(`/me/engines/${eng2.id}`);
  assert.equal((await camille.get('/me/engines')).engines[0].isDefault, true);

  app.llm.reply = () => ({ stages: [{ title: 'Démarrer', goal: 'g', lessons: [{ title: 'Un', how: ['a', 'b'] }, { goal: 'sans titre' }] }, { title: 'Vide', lessons: [] }] });
  const plan = await camille.post(`/learners/${id}/ai/plan`, { wish: 'Noa a peur des ronds-points' });
  assert.equal(plan.stages.length, 1);
  assert.equal(plan.stages[0].lessons[0].how, 'a\nb');
  assert.ok(!app.llm.asked.at(-1).includes('Noa'), 'le prénom ne part pas');
  assert.match(app.llm.asked.at(-1), /l’élève a peur des ronds-points/);

  let d = await camille.post('/learners', { name: 'Test', plan: 'empty' });
  const t = d.learner.id;
  d = await camille.post(`/learners/${t}/plan`, { ...plan, mode: 'replace' });
  assert.deepEqual(d.lessons.map((l) => l.title), ['Démarrer', 'Un']);

  app.llm.reply = () => ({ suggestions: [{ stage: 1, title: 'Deux', why: 'parce que' }, { stage: 99, title: 'Ailleurs' }] });
  const s = (await camille.post(`/learners/${t}/ai/improve`, {})).suggestions;
  assert.equal(s[0].parent, d.lessons[0].id);
  assert.equal(s[1].parent, null);
  d = await camille.post(`/learners/${t}/lessons/batch`, { lessons: s });
  assert.deepEqual(d.lessons.map((l) => l.title), ['Démarrer', 'Un', 'Deux', 'Ailleurs']);

  app.llm.reply = () => ({ lessons: [{ title: 'Petit pas' }] });
  const sub = (await camille.post(`/lessons/${d.lessons[1].id}/ai/detail`, {})).suggestions;
  assert.equal(sub[0].parent, d.lessons[1].id);

  app.llm.reply = () => ({ summary: 'Il regarde trop près.', advice: ['Parle moins'], goals: ['Regarder loin'], exercises: [{ title: 'Le huit', how: 'Parking', success: 'Sans toucher' }] });
  await camille.post(`/lessons/${d.lessons[1].id}/remarks`, { level: 'rework', text: 'Test regarde ses mains' });
  d = await camille.post(`/lessons/${d.lessons[1].id}/ai/advice`, {});
  assert.match(app.llm.asked.at(-1), /\(parent\).*l’élève regarde ses mains/);
  assert.equal(d.advice[0].exercises[0].title, 'Le huit');

  // L'IA distingue aussi le ressenti de l'élève dans ses conseils.
  const { path: tInvite } = await camille.post('/family/invites', { learner: t });
  const eleveT = app.browser();
  await eleveT.post('/auth/register', { login: 'elevet', password: 'un mot de passe long', invite: token(tInvite) });
  await eleveT.post(`/lessons/${d.lessons[1].id}/remarks`, { level: 'progress', text: 'Test se sent mieux aujourd’hui' });
  await camille.post(`/lessons/${d.lessons[1].id}/ai/advice`, {});
  assert.match(app.llm.asked.at(-1), /\(élève\).*ressenti : en progrès : """l’élève se sent mieux aujourd’hui"""/);
  d = await camille.post(`/learners/${t}/ai/outing`, { minutes: 30 });
  assert.equal(d.advice.length, 2);
  assert.equal(d.advice.find((a) => !a.lesson).goals[0], 'Regarder loin');
  await camille.post(`/learners/${t}/ai/outing`, { minutes: 30 });
  assert.equal((await camille.get(`/learners/${t}`)).advice.length, 2, 'les nouveaux conseils remplacent les anciens');
  // Une ancienne sortie notée après coup garde le déroulé ; la sortie du jour l'a utilisé.
  d = await camille.post(`/learners/${t}/drives`, { date: '2026-01-02' });
  assert.ok(d.advice.some((a) => !a.lesson));
  d = await camille.post(`/learners/${t}/drives`, { date: new Date().toISOString().slice(0, 10) });
  assert.deepEqual(d.advice.map((a) => !!a.lesson), [true]);

  // Raconter la sortie : l'IA range, rien n'est enregistré, et la même demande n'est payée qu'une fois.
  const before = await camille.get(`/learners/${t}`);
  const [one, two] = before.lessons.filter((x) => x.leaf);
  app.llm.reply = () => ({ lessons: [{ n: 2, level: 'acquired', text: 'Sans caler' }, { n: 2, level: 'rework', text: 'doublon' }, { n: 99, level: 'rework', text: 'inconnue' }], km: 12.5, minutes: 0, tags: ['nuit', 'lune'] });
  const story = { story: 'Test a très bien fait le deuxième exercice, 12,5 km de nuit.', lessons: [two.id] };
  const r = await camille.post(`/learners/${t}/ai/debrief`, story);
  assert.deepEqual(r, { lessons: [{ lesson: two.id, level: 'acquired', text: 'Sans caler' }], km: 12.5, minutes: null, tags: ['nuit'], reused: false });
  assert.ok(!app.llm.asked.at(-1).includes('Test '), 'le prénom ne part pas');
  assert.ok(app.llm.asked.at(-1).includes(one.title));
  const calls = app.llm.asked.length;
  assert.equal((await camille.post(`/learners/${t}/ai/debrief`, { ...story, lessons: [one.id, two.id] })).reused, true);
  assert.equal(app.llm.asked.length, calls);
  assert.deepEqual(await camille.get(`/learners/${t}`), before);
  assert.equal((await camille.call('POST', `/learners/${t}/ai/debrief`, { story: ' ' })).status, 400);

  app.llm.reply = () => ({ answer: 'Fais une pause.', steps: ['Respirer'] });
  assert.equal((await camille.post(`/learners/${t}/ai/ask`, { wish: 'Que faire si Test cale ?' })).answer, 'Fais une pause.');
  assert.match(app.llm.asked.at(-1), /si l’élève cale/);
  assert.ok((await camille.get('/auth/me')).ai.month.count > 5);

  app.llm.reply = () => ({ rien: true });
  assert.equal((await camille.call('POST', `/learners/${t}/ai/plan`, {})).status, 502);
  await camille.del(`/learners/${t}`);
});

test('IA : une clé enregistrée ne suit pas un changement de fournisseur ou d’adresse', async () => {
  const eng = await camille.post('/me/engines', { provider: 'openai_compatible', baseUrl: app.llm.url, model: 'faux', apiKey: 'cle-secrete-987654' });
  assert.equal((await camille.patch(`/me/engines/${eng.id}`, { model: 'faux-2' })).keyHint, '…7654');
  assert.equal((await camille.call('PATCH', `/me/engines/${eng.id}`, { provider: 'openai', model: 'gpt-5-mini' })).status, 400);
  assert.equal((await camille.patch(`/me/engines/${eng.id}`, { baseUrl: `${app.llm.url}/autre` })).keyHint, null);
  await camille.del(`/me/engines/${eng.id}`);
});

test('deuxième parent : invité, il modifie et profite de la clé de la famille', async () => {
  const { path } = await camille.post('/family/invites', {});
  const sam = await app.parent('Sam', { invite: token(path) });
  assert.equal((await sam.get('/auth/me')).ai.available, true);
  assert.equal((await sam.get('/me/engines')).engines.length, 0);
  await sam.patch(`/learners/${id}`, { examDate: '2027-06-01' });
  assert.equal((await app.browser().call('GET', `/invites/${token(path)}`)).status, 404, 'le lien ne sert qu’une fois');
  const home = await camille.get('/home');
  const m = home.members.find((x) => x.name === 'Sam');
  const kept = (await sam.post('/family/invites', {})).path;
  const reset = (await sam.post(`/family/members/${home.members.find((x) => x.kind === 'learner').id}/reset-link`)).path;
  await camille.del(`/family/members/${m.id}`);
  assert.equal((await sam.call('GET', `/learners/${id}`)).status, 404);
  assert.equal((await sam.call('POST', `/invites/${token(kept)}/accept`)).status, 404, 'son invitation ne le fait pas revenir');
  assert.equal((await app.browser().call('GET', `/auth/reset/${token(reset)}`)).status, 404, 'son lien pour l’élève ne sert plus');
});

test('une invitation enfant reste disponible après le refus d’un compte administrateur', async () => {
  const admin = await app.parent('Alex', { login: 'admin-invite@exemple.org' });
  const { user } = await admin.get('/auth/me');
  await camille.patch(`/admin/users/${user.id}`, { role: 'admin' });
  const { learner } = await camille.post('/learners', { name: 'Lou', country: 'ch', gearbox: 'manual' });
  const { path } = await camille.post('/family/invites', { learner: learner.id });
  const invite = token(path);
  assert.equal((await admin.call('POST', `/invites/${invite}/accept`)).status, 403);
  assert.equal((await app.browser().get(`/invites/${invite}`)).learner, 'Lou');
  await camille.del(`/learners/${learner.id}`);
});

test('mot de passe oublié par l’enfant : le parent crée un lien', async () => {
  const m = (await camille.get('/home')).members.find((x) => x.kind === 'learner');
  const { path } = await camille.post(`/family/members/${m.id}/reset-link`);
  const b = app.browser();
  assert.equal((await b.get(`/auth/reset/${token(path)}`)).login, 'noa');
  await b.post('/auth/reset', { token: token(path), password: 'encore un autre mot' });
  assert.equal((await noa.call('GET', '/home')).status, 401);
  await noa.post('/auth/login', { login: 'Noa', password: 'encore un autre mot' });
});

test('changer son mot de passe invalide le lien de réinitialisation en cours', async () => {
  const m = (await camille.get('/home')).members.find((x) => x.kind === 'learner');
  const { path } = await camille.post(`/family/members/${m.id}/reset-link`);
  const b = app.browser();
  assert.equal((await b.get(`/auth/reset/${token(path)}`)).login, 'noa');
  await noa.post('/me/password', { password: 'encore un autre mot', next: 'une nouvelle phrase secrète' });
  assert.equal((await b.call('GET', `/auth/reset/${token(path)}`)).status, 404);
});

test('administration : réglages, inscriptions fermées, contenu des familles absent', async () => {
  await camille.patch('/admin/settings', { registration: false, instanceName: 'Auto-école maison' });
  const r = await app.browser().call('POST', '/auth/register', { name: 'Tard', login: 'tard@exemple.org', password: 'trois mots sans lien 42' });
  assert.equal(r.status, 403);
  assert.equal((await app.browser().get('/about')).name, 'Auto-école maison');
  const text = JSON.stringify(await camille.get('/admin'));
  assert.ok(!text.includes('remarks') && !text.includes('hash":"'));
});

test('retirer l’accès de l’enfant garde son suivi ; supprimer le dernier parent efface la famille', async () => {
  const m = (await camille.get('/home')).members.find((x) => x.kind === 'learner');
  await camille.del(`/family/members/${m.id}`);
  assert.equal((await noa.call('GET', '/home')).status, 401);
  assert.equal((await camille.get(`/learners/${id}`)).learner.hasAccount, false);
  assert.equal((await camille.call('DELETE', '/me', { password: 'faux' })).status, 403);
  assert.equal(app.errors(), '');
});
