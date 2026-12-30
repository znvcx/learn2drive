import { api, net, primeCache } from './api.js';
import { store } from './store.js';
import { state, isParent, isPublicPage, loadHome, currentLearner, learnerInfo } from './state.js';
import { esc, icon, $, $$, toast, toastError, wordmark, plural, confirmBox, setRefs } from './ui.js';
import { install, isInstalled } from './pwa.js';
import { flushDrives, pendingLoss, waitingDrives } from './outbox.js';
import * as auth from './views/auth.js';
import * as home from './views/home.js';
import * as today from './views/today.js';
import * as plan from './views/plan.js';
import * as lesson from './views/lesson.js';
import * as drive from './views/drive.js';
import * as logbook from './views/logbook.js';
import * as guide from './views/guide.js';
import * as family from './views/family.js';
import * as account from './views/account.js';
import * as admin from './views/admin.js';
import * as about from './views/about.js';
import * as changelog from './views/changelog.js';
import * as invite from './views/invite.js';
import * as reset from './views/reset.js';
import { mountTelemetryAsk } from './telemetry.js';

const ID = '([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})';
const r = (s) => new RegExp(`^#/${s}$`);
const routes = [
  [/^#?\/?$/, home, 'today'],
  [r(`l/${ID}`), today, 'today'],
  [r(`l/${ID}/plan`), plan, 'plan'],
  [r(`l/${ID}/lesson/${ID}`), lesson, 'plan'],
  [r(`l/${ID}/drive`), drive, 'today'],
  [r(`l/${ID}/logbook`), logbook, 'logbook'],
  [r('guide'), guide, 'guide'],
  [r('family'), family, ''],
  [r('account'), account, ''],
  [r('admin'), admin, ''],
  [r('about'), about, ''],
  [r('changelog'), changelog, ''],
  [r('invite/([\\w-]{10,60})'), invite, ''],
  [r('reset-password/([\\w-]{10,60})'), reset, ''],
];

const app = document.getElementById('app');
let cleanup = null;
let last = '';

function shell() {
  const { me, about: a } = state;
  const inFamily = me?.user.hasFamily;
  app.innerHTML = `
    <a class="skip" href="#view">Aller au contenu</a>
    <div class="offline" data-offline hidden></div>
    <header class="top">
      <a class="brand" href="#/" aria-label="${esc(a.name)}, accueil">${wordmark(a.name)}</a>
      <span data-who></span>
      <nav class="tabs" aria-label="Navigation principale" hidden></nav>
      <div class="top-end">${
        me
          ? `<details class="menu"><summary aria-label="Menu ${esc(me.user.name)}">${icon('user')}<span>${esc(me.user.name)}</span></summary>
          <div class="menu-pop">
            ${isParent() && inFamily ? `<a href="#/family">${icon('users')}Famille et accès</a>` : ''}
            <a href="#/account">${icon('gear')}Réglages</a>
            ${me.user.role === 'admin' ? `<a href="#/admin">${icon('shield')}Administration</a>` : ''}
            <a href="#/about">${icon('info')}À propos</a>
            ${isInstalled() ? '' : `<button type="button" data-install>${icon('phone')}Installer l’application</button>`}
            ${me.portal ? `<a href="${esc(me.portal)}">${icon('logout')}Portail (déconnexion)</a>` : `<button type="button" data-logout>${icon('logout')}Se déconnecter</button>`}
          </div></details>`
          : ''
      }</div>
    </header>
    <main id="view" tabindex="-1"></main>
    <footer class="foot"><a href="#/about">À propos</a><a href="#/changelog">Version ${esc(a.version)}</a><a href="https://github.com/znvcx/learn2drive" target="_blank" rel="noopener noreferrer">Code source</a></footer>`;
  const menu = $('.menu');
  menu?.addEventListener('click', (e) => e.target.closest('a') && (menu.open = false));
  $('[data-install]')?.addEventListener('click', () => {
    menu.open = false;
    install();
  });
  $('[data-logout]')?.addEventListener('click', () => logout());
  paintNetwork();
}

async function logout(to = '#/') {
  const lost = pendingLoss();
  if (lost.length && !(await confirmBox(`${lost.join(' ')} Se déconnecter efface tout cela.`, 'Se déconnecter'))) return;
  try {
    await api.post('/auth/logout');
  } catch (err) {
    // Sans réseau, la session resterait ouverte : mieux vaut le dire.
    return toastError(err);
  }
  store.clear();
  state.me = null;
  location.hash = to;
  boot();
}

/** Onglets et choix de l'enfant : relus à chaque page, l'enfant affiché peut changer. */
function paintNav(nav) {
  const tabs = $('.tabs');
  const id = state.me && state.learners.length ? currentLearner() : null;
  document.body.classList.toggle('has-tabs', !!id);
  document.body.classList.toggle('is-driving', /\/drive$/.test(location.hash));
  tabs.hidden = !id;
  const who = $('[data-who]');
  who.innerHTML = '';
  if (!id) return;
  tabs.innerHTML = [
    ['today', `#/l/${id}`, 'home', 'En ce moment'],
    ['plan', `#/l/${id}/plan`, 'road', 'Programme'],
    ['logbook', `#/l/${id}/logbook`, 'book', 'Carnet'],
    ['guide', '#/guide', 'help', 'Conseils'],
  ]
    .map(([k, href, i, label]) => `<a href="${href}" ${k === nav ? 'aria-current="page"' : ''}>${icon(i)}<span>${label}</span></a>`)
    .join('');
  if (!isParent()) return;
  if (state.learners.length > 1) {
    who.innerHTML = `<select class="who" aria-label="Enfant suivi">${state.learners.map((l) => `<option value="${esc(l.id)}" ${l.id === id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>`;
    $('select', who).addEventListener('change', (e) => {
      const to = e.target.value;
      store.set('learner', to);
      const tab = /\/(plan|logbook)$/.exec(location.hash)?.[0] || '';
      location.hash = `#/l/${to}${tab}`;
    });
  } else who.innerHTML = `<b>${esc(learnerInfo(id).name)}</b>`;
}

function paintNetwork() {
  const el = $('[data-offline]');
  if (!el) return;
  const n = waitingDrives().length;
  el.hidden = !net.offline && !n;
  el.textContent = net.offline ? `Pas de réseau, ou trop faible : tu vois la dernière version connue.${n ? ` ${plural(n, 'sortie attend', 'sorties attendent')} d’être envoyée${n > 1 ? 's' : ''}.` : ''}` : `${plural(n, 'sortie attend', 'sorties attendent')} d’être envoyée${n > 1 ? 's' : ''}.`;
}
window.addEventListener('l2d:network', paintNetwork);

document.addEventListener('click', (e) => {
  const menu = $('.menu[open]');
  if (menu && !menu.contains(e.target)) menu.open = false;
  // Le lien d'évitement ne doit pas passer pour une page.
  if (e.target.closest?.('.skip')) {
    e.preventDefault();
    $('#view')?.focus();
  }
});
document.addEventListener('keydown', (e) => {
  const menu = $('.menu[open]');
  if (e.key === 'Escape' && menu) {
    menu.open = false;
    $('summary', menu).focus();
  }
});

const telemetryAsk = {
  render: (root) =>
    mountTelemetryAsk(root, async (answered) => {
      if (answered) state.me = await api.get('/auth/me').catch(() => ({ ...state.me, telemetryAsk: false }));
      else state.me.telemetryAsk = false;
      navigate().catch(toastError);
    }),
};

async function navigate() {
  const hash = location.hash || '#/';
  if (!state.me && !isPublicPage(hash)) return show(auth, [], hash, '');
  // Question à l'administrateur, seule à l'écran, tant qu'il n'a pas répondu.
  if (state.me?.telemetryAsk && !net.offline && !isPublicPage(hash)) return show(telemetryAsk, [], hash, '');
  const hit = routes.map(([re, view, nav]) => ({ m: re.exec(hash), view, nav })).find((x) => x.m);
  if (!hit) return location.replace('#/');
  // Un enfant lit seulement : ces pages n'ont rien pour lui (le serveur refuse de toute façon).
  if ((hit.view === drive || hit.view === family) && !isParent()) return location.replace('#/');
  if (hit.view === admin && state.me?.user.role !== 'admin') return location.replace('#/');
  return show(hit.view, hit.m.slice(1), hash, hit.nav);
}

let run = 0;
async function show(view, args, hash, nav) {
  const mine = ++run;
  const box = document.createElement('div');
  box.className = 'view';
  let done;
  try {
    done = await view.render(box, ...args);
  } catch (err) {
    if (err.status === 401) return boot();
    box.innerHTML = `<section class="empty"><h1 class="h1">${err.status === 404 ? 'Introuvable' : 'Impossible d’ouvrir cette page'}</h1><p>${esc(err.message)}</p><a class="btn btn-main" href="#/">Revenir à l’accueil</a></section>`;
  }
  // Une autre page a été demandée entre-temps : celle-ci arrive trop tard.
  if (mine !== run) return done?.();
  const swap = () => {
    $('#view').replaceChildren(box);
    paintNav(nav);
    if (hash !== last) window.scrollTo(0, 0);
  };
  cleanup?.();
  cleanup = typeof done === 'function' ? done : null;
  // Fondu d'une page à l'autre, jamais pour une simple mise à jour de la même page.
  const fade = last && hash !== last && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (fade) await document.startViewTransition(swap).updateCallbackDone.catch(() => {});
  else swap();
  if (mine !== run) return undefined;
  if (last && hash !== last) $('#view').focus({ preventScroll: true });
  last = hash;
  const h = $('h1', box);
  document.title = h && hash !== '#/' ? `${h.textContent.trim()}, ${state.about.name}` : state.about.name;
  return undefined;
}

async function boot() {
  state.about = await api.get('/about');
  setRefs(state.about);
  const me = await api.get('/auth/me').catch((err) => {
    if (err.status === 401) return null;
    throw err;
  });
  // Une autre personne sur cet appareil : ce que la précédente y a laissé disparaît.
  const owner = store.get('owner');
  if (me && owner && owner !== me.user.id) {
    store.clear();
    primeCache('/about', state.about);
    primeCache('/auth/me', me);
  }
  if (me) store.set('owner', me.user.id);
  state.me = me;
  state.learners = [];
  if (me?.user.hasFamily) await loadHome();
  shell();
  await navigate();
  sendWaiting();
  keepAll();
}

/** Garde le suivi de chaque enfant sur l'appareil : au départ d'une sortie, le réseau manque parfois déjà. */
async function keepAll() {
  if (state.learners.length < 2) return;
  for (const l of state.learners) {
    if (net.offline) return;
    await api.get(`/learners/${l.id}`).catch(() => {});
  }
}

/** Envoie les sorties notées sans réseau, puis rafraîchit la page (sauf pendant une saisie). */
async function sendWaiting() {
  if (!state.me || !waitingDrives().length) return;
  const n = await flushDrives();
  paintNetwork();
  if (!n) return;
  toast(`${plural(n, 'sortie enregistrée', 'sorties enregistrées')}.`);
  const editing = document.activeElement?.matches?.('input, textarea, select') && $('#view')?.contains(document.activeElement);
  if (!/\/drive$/.test(location.hash) && !$('dialog[open]') && !editing) navigate().catch(toastError);
}
window.addEventListener('online', () => sendWaiting().catch(() => {}));
// « online » ne dit rien d'un réseau faible ni d'un serveur arrêté : la première réponse reçue relance aussi l'envoi.
window.addEventListener('l2d:network', () => !net.offline && sendWaiting().catch(() => {}));
setInterval(() => sendWaiting().catch(() => {}), 30_000);

const start = () =>
  boot().catch((err) => {
    app.innerHTML = `<section class="empty" style="padding:2rem"><h1 class="h1">Le serveur ne répond pas</h1><p>${esc(err.message)}</p><button class="btn btn-main">Réessayer</button></section>`;
    $('button', app).addEventListener('click', () => location.reload());
  });
window.addEventListener('hashchange', () => {
  // Bouton « retour » du téléphone : une fenêtre ouverte ne doit pas rester par-dessus la page suivante.
  $$('dialog[open]').forEach((d) => d.close());
  navigate().catch(toastError);
});
window.addEventListener('l2d:boot', start);
window.addEventListener('l2d:logout', (e) => logout(e.detail?.to || '#/'));
/** Redessine la page affichée, après une modification. */
window.addEventListener('l2d:refresh', () => navigate().catch(toastError));
start();
