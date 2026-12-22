import { store } from './store.js';

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const KEEP = /^\/(about|auth\/me|home|learners\/[0-9a-f-]{36})$/;
export const net = { offline: false };
const setOffline = (v) => {
  if (net.offline === v) return;
  net.offline = v;
  window.dispatchEvent(new CustomEvent('l2d:network'));
};

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`api${path}`, { method, credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-learn2drive': '1' }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    setOffline(true);
    const kept = method === 'GET' && KEEP.test(path) && store.get(`cache:${path}`);
    if (kept) return kept;
    throw new ApiError(0, 'Pas de réseau, ou le serveur ne répond pas.');
  }
  setOffline(false);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || `Le serveur a répondu ${res.status}.`);
  // Un portail de connexion peut répondre une page web à la place des données.
  if (!data) throw new ApiError(res.status, 'Réponse inattendue du serveur. Recharge la page.');
  if (method === 'GET' && KEEP.test(path)) store.set(`cache:${path}`, data);
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b = {}) => request('POST', p, b),
  patch: (p, b = {}) => request('PATCH', p, b),
  del: (p, b) => request('DELETE', p, b),
};
