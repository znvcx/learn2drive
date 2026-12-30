// Démonstration : une base jetable (data-demo/) avec une famille inventée. Aucune clé nécessaire.
//   npm run demo     parent : demo@exemple.org   enfant : noe1   mot de passe : papier ciseaux ruban
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(import.meta.dirname, '..', 'data-demo');
fs.rmSync(dir, { recursive: true, force: true });
Object.assign(process.env, { DATA_DIR: dir, APP_SECRET: process.env.APP_SECRET || 'demo'.repeat(10), PORT: process.env.PORT || '3301', ALLOW_PRIVATE_URLS: 'true', TELEMETRY_URL: '' });

await import('../src/server.js');
const base = `http://127.0.0.1:${process.env.PORT}/api`;
const PASSWORD = 'papier ciseaux ruban';

function browser() {
  let cookie = '';
  return async (method, url, body) => {
    const res = await fetch(base + url, { method, headers: { 'content-type': 'application/json', 'x-learn2drive': '1', cookie }, body: body && JSON.stringify(body) });
    if (res.headers.getSetCookie().length) cookie = res.headers.getSetCookie()[0].split(';')[0];
    const data = await res.json();
    if (!res.ok) throw new Error(`${method} ${url} : ${data.error}`);
    return data;
  };
}
const parent = browser();
for (let i = 0; ; i++) {
  try {
    await parent('GET', '/about');
    break;
  } catch (err) {
    if (i > 40) throw err;
    await new Promise((r) => setTimeout(r, 100));
  }
}

const date = (days) => new Date(Date.now() + days * 86_400_000).toLocaleDateString('sv-SE');
await parent('POST', '/auth/register', { name: 'Camille', login: 'demo@exemple.org', password: PASSWORD });

/** Une sortie : `marks` donne [étape, rang de la leçon, niveau, remarque]. */
async function drive(d, ago, minutes, km, tags, note, marks) {
  const leaves = (n) => {
    const stage = d.lessons.filter((x) => x.depth === 0)[n - 1];
    return d.lessons.filter((x) => x.stage === stage.id && x.leaf);
  };
  const remarks = marks.flatMap(([stage, rank, level, text = '']) => (rank === 'all' ? leaves(stage) : [leaves(stage)[rank]]).map((l) => ({ lesson: l.id, level, text })));
  // Une leçon citée à part l'emporte sur « toute l'étape ».
  const last = [...new Map(remarks.map((r) => [r.lesson, r])).values()];
  return parent('POST', `/learners/${d.learner.id}/drives`, { id: crypto.randomUUID(), date: date(-ago), minutes, km, tags, note, remarks: last });
}

let noe = await parent('POST', '/learners', { name: 'Noé', country: 'ch', gearbox: 'manual', permitDate: date(-75), targetKm: 3000, plan: 'builtin' });
noe = await drive(noe, 62, 40, 1.5, ['parking'], 'Première fois derrière le volant. Très attentif, un peu crispé sur la pédale.', [[1, 'all', 'acquired'], [2, 0, 'progress'], [2, 1, 'rework', 'Relâche l’embrayage d’un coup dès que la voiture bouge.']]);
noe = await drive(noe, 48, 45, 4, ['parking'], 'Beaucoup plus détendu. Dix démarrages sans caler à la fin.', [[2, 'all', 'progress'], [2, 0, 'acquired'], [2, 1, 'progress', 'Trouve le point de patinage presque à chaque fois.']]);
noe = await drive(noe, 30, 50, 12, ['parking', 'quartier'], 'Il annonce lui-même ce qu’il va faire. On continue comme ça.', [[2, 'all', 'acquired'], [3, 0, 'progress'], [3, 1, 'progress', 'Regarde encore le levier en passant la troisième.']]);
noe = await drive(noe, 9, 55, 18, ['quartier', 'pluie'], 'Première sortie sous la pluie : il a ralenti de lui-même.', [[3, 0, 'acquired'], [3, 1, 'progress'], [3, 2, 'rework', 'Recule de vingt centimètres avant de partir. Tenir le frein plus longtemps.'], [3, 3, 'rework', 'Oublie l’angle mort avant de reculer.']]);

let lea = await parent('POST', '/learners', { name: 'Léa', country: 'ch', gearbox: 'manual', permitDate: date(-8), targetKm: 3000, plan: 'builtin' });
lea = await drive(lea, 4, 30, 0.8, ['parking'], 'Elle a voulu recommencer tout de suite.', [[1, 0, 'acquired'], [1, 1, 'progress']]);

const invite = await parent('POST', '/family/invites', { learner: noe.learner.id });
await browser()('POST', '/auth/register', { login: 'noe1', password: PASSWORD, invite: invite.path.split('/').at(-1) });
console.log(`\nDémonstration prête : http://127.0.0.1:${process.env.PORT}\n  parent : demo@exemple.org\n  enfant : noe1\n  mot de passe : ${PASSWORD}\n`);
