// État partagé de l'interface.
import { api } from './api.js';
import { store } from './store.js';

export const state = {
  about: null, // informations publiques de l'instance
  me: null, // compte connecté (null sinon)
  learners: [], // enfants visibles par ce compte
  members: [], // membres de la famille (parents seulement)
  detail: null, // suivi affiché
};

export const isParent = () => state.me?.user.kind === 'parent';
export const canUseAI = () => isParent() && state.me.ai.available;
/** Pages lisibles sans compte. */
export const isPublicPage = (hash) => /^#\/(about$|changelog$|invite\/|reset-password\/)/.test(hash);
/** Recharge le compte et la coque (connexion, déconnexion, changement de famille). */
export const reboot = () => window.dispatchEvent(new CustomEvent('l2d:boot'));

export async function loadHome() {
  const { learners, members } = await api.get('/home');
  Object.assign(state, { learners, members });
}
export const currentLearner = () => {
  const id = store.get('learner');
  return state.learners.find((l) => l.id === id)?.id || state.learners[0]?.id || null;
};
export const learnerInfo = (id) => state.learners.find((l) => l.id === id);

/** Suivi complet d'un enfant. Les modifications renvoient le suivi à jour : setDetail évite de le relire. */
export async function loadDetail(id) {
  return setDetail(await api.get(`/learners/${id}`));
}
export function setDetail(d) {
  state.detail = d;
  store.set('learner', d.learner.id);
  store.set(`cache:/learners/${d.learner.id}`, d);
  return d;
}
