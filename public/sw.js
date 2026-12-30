// Service worker de Learn2Drive : rend l'application installable et garde l'interface
// disponible hors ligne. Les données (API) ne sont jamais mises en cache.
//
// L'interface passe d'abord par le réseau (une mise à jour du serveur se voit tout de suite) ;
// la copie en cache ne sert que si le réseau manque. Les polices, elles, ne changent jamais.
const CACHE = 'l2d-shell-v1';
const SHELL = [
  './',
  'css/app.css',
  'js/api.js',
  'js/app.js',
  'js/draft.js',
  'js/engines.js',
  'js/learner.js',
  'js/outbox.js',
  'js/pwa.js',
  'js/scene.js',
  'js/state.js',
  'js/telemetry.js',
  'js/store.js',
  'js/theme.js',
  'js/ui.js',
  'js/views/about.js',
  'js/views/account.js',
  'js/views/admin.js',
  'js/views/auth.js',
  'js/views/changelog.js',
  'js/views/drive.js',
  'js/views/family.js',
  'js/views/guide.js',
  'js/views/home.js',
  'js/views/invite.js',
  'js/views/lesson.js',
  'js/views/logbook.js',
  'js/views/plan.js',
  'js/views/reset.js',
  'js/views/today.js',
  'changelog.json',
  'favicon.svg',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'fonts/overpass.woff2',
];

const scope = new URL(self.registration.scope);
const inScope = (url) => url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
const relPath = (url) => url.pathname.slice(scope.pathname.length);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // Une ressource manquante (portail SSO, réseau instable) ne doit pas bloquer l'installation.
      .then((cache) => Promise.all(SHELL.map((p) => cache.add(new Request(p, { cache: 'no-cache', credentials: 'same-origin' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('l2d-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** Seules les vraies réponses de l'application vont en cache, jamais une redirection vers le portail de connexion. */
const cacheable = (res) => res && res.ok && res.type === 'basic' && !res.redirected;

/** Écrit la réponse en cache sans bloquer ni faire échouer la requête si le stockage refuse. */
function keepInCache(cache, key, res, waitUntil) {
  if (!cacheable(res)) return;
  const write = cache.put(key, res.clone()).catch((err) => {
    console.warn('Écriture du cache refusée', err);
  });
  waitUntil?.(write);
}

// Réseau trop faible (campagne, parking souterrain) : après PATIENCE, la copie s'affiche, et les fichiers
// suivants ne font plus attendre pendant un moment.
// Une demande figée est abandonnée : sinon elle garde une des rares connexions du navigateur, même au retour du réseau.
const PATIENCE = 4000;
const GIVE_UP = 9000;
let slowUntil = 0;

async function networkFirst(request, cacheKey = request, waitUntil) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(cacheKey);
  const fresh = fetch(request, hit ? { signal: AbortSignal.timeout(GIVE_UP) } : undefined).then((res) => {
    keepInCache(cache, cacheKey, res, waitUntil);
    // Serveur en redémarrage : la copie vaut mieux que la page d'erreur du proxy.
    return hit && res.status >= 500 ? hit : res;
  });
  if (!hit) return fresh;
  const answer = fresh.catch(() => hit);
  if (Date.now() < slowUntil) {
    waitUntil?.(answer);
    return hit;
  }
  let timer;
  const wait = new Promise((resolve) => {
    timer = setTimeout(() => {
      slowUntil = Date.now() + 30_000;
      waitUntil?.(answer);
      resolve(hit);
    }, PATIENCE);
  });
  return Promise.race([answer, wait]).finally(() => clearTimeout(timer));
}

async function cacheFirst(request, waitUntil) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  keepInCache(cache, request, res, waitUntil);
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!inScope(url)) return;
  const rel = relPath(url);
  if (rel.startsWith('api/') || rel === 'sw.js') return;
  const waitUntil = (p) => event.waitUntil(p);

  if (request.mode === 'navigate') {
    // Toutes les pages sont la même coquille (routage par #) : une seule copie, rangée sous './'.
    event.respondWith(networkFirst(request, new URL('./', scope).href, waitUntil));
  } else if (rel.startsWith('fonts/')) {
    event.respondWith(cacheFirst(request, waitUntil));
  } else {
    event.respondWith(networkFirst(request, request, waitUntil));
  }
});
