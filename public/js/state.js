// État partagé de l'interface.
import { api, primeCache } from './api.js';
import { store } from './store.js';

export const state = {
  about: null, // informations publiques de l'instance
  me: null, // compte connecté (null sinon)
  learners: [], // enfants visibles par ce compte
  members: [], // membres de la famille (parents seulement)
  detail: null, // suivi affiché
};

export const isParent = () => state.me?.user.kind === 'parent';
/** Pages lisibles sans compte. */
export const isPublicPage = (hash) => /^#\/(about$|changelog$|invite\/|reset-password\/)/.test(hash);
/** Recharge le compte et la coque (connexion, déconnexion, changement de famille). */
export const reboot = () => window.dispatchEvent(new CustomEvent('l2d:boot'));
/** Déconnecte le compte et recharge la coque sur `to`. */
export const signOut = (to = '#/') => window.dispatchEvent(new CustomEvent('l2d:logout', { detail: { to } }));

export async function loadHome() {
  const { learners, members } = await api.get('/home');
  Object.assign(state, { learners, members });
}
export const currentLearner = () => {
  const id = store.get('learner');
  return state.learners.find((l) => l.id === id)?.id || state.learners[0]?.id || null;
};
export const learnerInfo = (id) => state.learners.find((l) => l.id === id);

let freshDetailId = null;
/** Suivi complet d'un enfant. Réutilise une fois le suivi fraîchement reçu par setDetail(d, true). */
export async function loadDetail(id) {
  if (freshDetailId === id && state.detail?.learner.id === id) {
    freshDetailId = null;
    return state.detail;
  }
  freshDetailId = null;
  return setDetail(await api.get(`/learners/${id}`));
}
export function setDetail(d, fresh = false) {
  state.detail = d;
  freshDetailId = fresh ? d.learner.id : null;
  store.set('learner', d.learner.id);
  primeCache(`/learners/${d.learner.id}`, d);
  return d;
}
