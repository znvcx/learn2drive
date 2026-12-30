import { store } from './store.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const KEEP = /^\/(about|auth\/me|home|learners\/[0-9a-f-]{36})$/;
const cacheKey = (path) => `cache:${path}`;
export const primeCache = (path, data) => {
  if (KEEP.test(path)) store.set(cacheKey(path), data);
};
export const net = { offline: false };
const setOffline = (v) => {
  if (net.offline === v) return;
  net.offline = v;
  window.dispatchEvent(new CustomEvent('l2d:network'));
};

// En voiture, un réseau trop faible est pire qu'une coupure : passé ce délai, la copie de l'appareil prend le relais.
// Ensuite, les lectures suivantes n'attendent presque plus, jusqu'à la première réponse : ouvrir l'application en demande plusieurs.
const SLOW = 6000;
const HURRY = 800;
let slowUntil = 0;

async function request(method, path, body, ms) {
  const kept = method === 'GET' && KEEP.test(path) && store.get(cacheKey(path));
  const limit = ms || (kept ? (Date.now() < slowUntil ? HURRY : SLOW) : 0);
  let res;
  let data = null;
  try {
    res = await fetch(`api${path}`, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-learn2drive': '1' }, body: body === undefined ? undefined : JSON.stringify(body), signal: limit ? AbortSignal.timeout(limit) : undefined });
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch {
      // Page web d'un portail ou d'un proxy : traitée plus bas.
    }
    // Le proxy ou le tunnel répond, mais pas l'application (redémarrage, serveur injoignable) : pareil qu'une coupure.
    if (res.status >= 500 && !data?.error) throw new Error('serveur absent');
  } catch (err) {
    if (err.name === 'TimeoutError') slowUntil = Date.now() + 30_000;
    setOffline(true);
    if (kept) return kept;
    throw new ApiError(0, 'Pas de réseau, ou le serveur ne répond pas.');
  }
  slowUntil = 0;
  setOffline(false);
  // fromApp : le refus vient bien de l'application, pas d'une page d'erreur d'un proxy ou d'un portail.
  if (!res.ok) throw Object.assign(new ApiError(res.status, data?.error || `Le serveur a répondu ${res.status}.`), { fromApp: !!data?.error });
  // Un portail de connexion peut répondre une page web à la place des données.
  if (!data) throw new ApiError(res.status, 'Réponse inattendue du serveur. Recharge la page.');
  if (method === 'GET' && KEEP.test(path)) primeCache(path, data);
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  /** ms : délai au-delà duquel l'envoi compte comme une coupure. À réserver à ce qui se renvoie sans doublon. */
  post: (p, b = {}, ms = 0) => request('POST', p, b, ms),
  patch: (p, b = {}) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
