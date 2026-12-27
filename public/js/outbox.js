// Les sorties finies sans réseau attendent ici. Leur identifiant est choisi sur l'appareil :
// un envoi répété ne crée pas de doublon.
import { api } from './api.js';
import { store } from './store.js';
import { toast } from './ui.js';

export const waitingDrives = () => store.get('outbox') || [];

export function queueDrive(learner, body) {
  return store.set('outbox', [...waitingDrives().filter((x) => x.body.id !== body.id), { learner, body }]);
}

const SEND_MS = 12_000;
export const sendDrive = (learner, body) => api.post(`/learners/${learner}/drives`, body, SEND_MS);

let sending = false;
/** Envoie ce qui attend ; renvoie le nombre de sorties enregistrées. */
export async function flushDrives() {
  if (sending) return 0;
  sending = true;
  let n = 0;
  try {
    for (const item of waitingDrives()) {
      try {
        await sendDrive(item.learner, item.body);
        n++;
      } catch (err) {
        // Seul un refus de l'application retire la sortie : un 404 de proxy la laisse attendre.
        if (!err.fromApp || ![400, 404, 409].includes(err.status)) break;
        if (err.status === 400) {
          // Une valeur est refusée : la sortie redevient un brouillon à corriger, dès que la place est libre.
          if (store.get('draft') || /\/drive$/.test(location.hash)) continue;
          const { remarks, ...rest } = item.body;
          if (!store.set('draft', { learner: item.learner, startedAt: null, ...rest, items: remarks })) continue;
          toast(`La sortie du ${item.body.date} est à corriger : ${err.message} Touche « Reprendre la sortie ».`, { kind: 'error', ms: 9000 });
        } else toast(`Une sortie du ${item.body.date} n’a pas pu être enregistrée : ${err.message}`, { kind: 'error', ms: 9000 });
      }
      store.set('outbox', waitingDrives().filter((x) => x.body.id !== item.body.id));
    }
  } finally {
    sending = false;
  }
  return n;
}
