// Les sorties finies sans réseau attendent ici. Leur identifiant est choisi sur l'appareil :
// un envoi répété ne crée pas de doublon.
import { api } from './api.js';
import { store } from './store.js';
import { toast } from './ui.js';

export const waitingDrives = () => store.get('outbox') || [];

export function queueDrive(learner, body) {
  return store.set('outbox', [...waitingDrives().filter((x) => x.body.id !== body.id), { learner, body }]);
}

let sending = false;
/** Envoie ce qui attend ; renvoie le nombre de sorties enregistrées. */
export async function flushDrives() {
  if (sending) return 0;
  sending = true;
  let n = 0;
  try {
    for (const item of waitingDrives()) {
      try {
        await api.post(`/learners/${item.learner}/drives`, item.body);
        n++;
      } catch (err) {
        // Refus définitif (enfant supprimé, date fausse) : inutile de réessayer sans fin. Le reste attendra.
        if (![400, 404, 409].includes(err.status)) break;
        toast(`Une sortie du ${item.body.date} n’a pas pu être enregistrée : ${err.message}`, { kind: 'error', ms: 9000 });
      }
      store.set('outbox', waitingDrives().filter((x) => x.body.id !== item.body.id));
    }
  } finally {
    sending = false;
  }
  return n;
}
