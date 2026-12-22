// Réglages de l'instance, modifiables dans l'administration.
import { q } from '../db/index.js';
import { config } from '../config.js';
import { HttpError, cleanText, cleanNumber, jsonParse } from '../lib/util.js';

const DEFAULTS = {
  instanceName: 'Learn2Drive',
  registration: config.allowRegistration,
  // Les moteurs de l'instance servent à toutes les familles, dans ces limites. 0 = sans limite.
  shareEngines: true,
  dailyQuota: 30,
  monthlyBudget: 0,
};

export function getSetting(name) {
  const row = q.one('SELECT value FROM settings WHERE key = ?', name);
  return row ? jsonParse(row.value, DEFAULTS[name]) : DEFAULTS[name];
}

export const allSettings = () => Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, getSetting(k)]));

const CHECK = {
  instanceName: (v) => {
    const s = cleanText(v, 40);
    if (!s) throw new HttpError(400, 'Donne un nom à l’application.');
    return s;
  },
  registration: (v) => v === true,
  shareEngines: (v) => v === true,
  dailyQuota: (v) => cleanNumber(v, 0, 1000, 0, 'Le nombre d’appels par jour') ?? 0,
  monthlyBudget: (v) => cleanNumber(v, 0, 10_000, 2, 'Le budget') ?? 0,
};

export function updateSettings(patch) {
  const next = Object.keys(CHECK).filter((k) => patch[k] !== undefined).map((k) => [k, CHECK[k](patch[k])]);
  for (const [k, v] of next) q.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
  return allSettings();
}
