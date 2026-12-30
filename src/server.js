import path from 'node:path';
import { readFileSync } from 'node:fs';
import express from 'express';
import { config } from './config.js';
import { db } from './db/index.js';
import { loadUser, requireAuth, requireAdmin, requireHeader, rateLimit } from './lib/auth.js';
import { router as authRoutes } from './routes/auth.js';
import { startTelemetry } from './services/telemetry.js';
import { adminExists, hasAnyUser, mePayload } from './services/users.js';
import { router as meRoutes } from './routes/me.js';
import { router as adminRoutes } from './routes/admin.js';
import { router as familyRoutes } from './routes/family.js';
import { getSetting } from './services/settings.js';
import { findInvite, acceptInvite } from './services/families.js';
import { COUNTRIES, CHECKED } from './data/countries.js';
import { LEVEL_LABELS, TAGS } from './services/learners.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  // Les liens d'invitation portent un jeton : l'adresse de la page ne part jamais vers un autre site.
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};
app.use((req, res, next) => {
  res.set(SECURITY_HEADERS);
  if (config.secureCookies || req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

const api = express.Router();
// Un programme complet proposé par l'IA pèse plus qu'un formulaire.
api.use(express.json({ limit: '512kb' }));
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex');
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) req.body = {};
  next();
});
api.use(loadUser, requireHeader);

/** Ce que l'interface doit savoir avant même la connexion. */
api.get('/about', (_req, res) => {
  res.json({
    version: pkg.version,
    name: getSetting('instanceName'),
    registration: getSetting('registration'),
    setup: adminExists() ? null : { codeRequired: !!config.setupCode, firstUser: !hasAnyUser() },
    countries: COUNTRIES,
    rulesChecked: CHECKED,
    levels: LEVEL_LABELS,
    tags: TAGS,
  });
});
api.use('/auth', authRoutes);

// Une invitation se lit sans compte, pour savoir qui invite et pourquoi s'inscrire.
api.get('/invites/:token', (req, res) => {
  rateLimit(`invite-read:${req.ip}`, 60);
  const i = findInvite(req.params.token);
  res.json({ from: i.author_name, learner: i.learner_name });
});

api.use(requireAuth);
api.post('/invites/:token/accept', (req, res) => {
  acceptInvite(req.params.token, req.user);
  res.json(mePayload(req.user.id));
});
api.use('/me', meRoutes);
api.use('/admin', requireAdmin, adminRoutes);
api.use('/', familyRoutes);
api.use((_req, _res, next) => next(Object.assign(new Error('Route inconnue.'), { status: 404 })));

const BODY_ERRORS = { 'entity.parse.failed': 'Requête mal formée.', 'entity.too.large': 'Requête trop volumineuse.' };
api.use((err, _req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  if (!err.status) console.error('[api]', err);
  res.status(status).json({ error: !err.status ? 'Erreur interne du serveur.' : BODY_ERRORS[err.type] || err.message });
});
app.use('/api', api);

// Police auto-hébergée (aucune requête vers un service tiers).
const F = 'node_modules/@fontsource-variable/overpass/files';
const FONTS = { 'overpass.woff2': `${F}/overpass-latin-wght-normal.woff2`, 'overpass-ext.woff2': `${F}/overpass-latin-ext-wght-normal.woff2` };
app.get('/fonts/:file', (req, res) => {
  if (!Object.hasOwn(FONTS, req.params.file)) return res.status(404).end();
  res.sendFile(path.join(config.root, FONTS[req.params.file]), { headers: { 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': 'font/woff2' } });
});

app.use(
  express.static(config.publicDir, {
    maxAge: '1h',
    setHeaders: (res, file) => {
      if (/\.(js|css|html|json|webmanifest)$/.test(file)) res.set('Cache-Control', 'no-cache');
    },
  })
);
app.use((_req, res) => res.status(404).type('text').send('Introuvable.'));

const server = app.listen(config.port, config.host, (err) => {
  // Express 5 passe aussi ici les échecs d'écoute : sans ce test, le démarrage semblait réussi.
  if (err) {
    const why = err.code === 'EADDRINUSE' ? 'ce port est déjà utilisé. Arrête l’autre programme ou change PORT' : err.message;
    console.error(`Démarrage impossible sur ${config.host}:${config.port} : ${why}.`);
    process.exit(1);
  }
  console.log(`\n  Learn2Drive tourne sur http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port}\n`);
  if (!adminExists()) console.log(config.setupCode ? "  Crée le premier compte avec le code d'installation pour devenir administrateur." : '  Le premier compte créé deviendra administrateur.');
});

// Statistiques communes : une fois par semaine, seulement si l'administrateur a dit oui.
startTelemetry();

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    server.close();
    setTimeout(() => {
      db.close();
      process.exit(0);
    }, 300).unref();
  });
