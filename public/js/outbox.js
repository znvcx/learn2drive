// Les sorties finies sans réseau attendent ici. Leur identifiant est choisi sur l'appareil :
// un envoi répété ne crée pas de doublon.
import { api } from './api.js';
import { bodyToDraft } from './draft.js';
import { store } from './store.js';
import { plural, toast } from './ui.js';

export const waitingDrives = () => store.get('outbox') || [];

export function queueDrive(learner, body) {
  return store.set('outbox', [...waitingDrives().filter((x) => x.body.id !== body.id), { learner, body }]);
}

export function removeWaitingDrive(driveId) {
  return store.set('outbox', waitingDrives().filter((x) => x.body.id !== driveId));
}

function setWaitingError(driveId, error) {
  store.set('outbox', waitingDrives().map((x) => (x.body.id === driveId ? { ...x, error } : x)));
}

/** Ce qui sera effacé sur cet appareil si on change de compte ou qu'on se déconnecte. */
export function pendingLoss() {
  const n = waitingDrives().length;
  return [n && `${plural(n, 'sortie attend', 'sorties attendent')} encore le réseau sur cet appareil.`, store.get('draft') && 'Une sortie commencée n’est pas enregistrée.'].filter(Boolean);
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
        if (!err.fromApp || ![400, 404, 409].includes(err.status)) {
          setWaitingError(item.body.id, err.message || 'Envoi impossible pour le moment.');
          break;
        }
        if (err.status === 400) {
          // Une valeur est refusée : la sortie redevient un brouillon à corriger, dès que la place est libre.
          if (store.get('draft') || /\/drive$/.test(location.hash)) {
            setWaitingError(item.body.id, `${err.message} Termine ou abandonne le brouillon en cours pour la corriger.`);
            continue;
          }
          if (!store.set('draft', bodyToDraft(item.learner, item.body))) {
            setWaitingError(item.body.id, err.message);
            continue;
          }
          toast(`La sortie du ${item.body.date} est à corriger : ${err.message} Touche « Reprendre la sortie ».`, { kind: 'error', ms: 9000 });
        } else toast(`Une sortie du ${item.body.date} n’a pas pu être enregistrée : ${err.message}`, { kind: 'error', ms: 9000 });
      }
      removeWaitingDrive(item.body.id);
    }
  } finally {
    sending = false;
  }
  return n;
}
