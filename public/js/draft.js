// Format unique du brouillon de sortie et conversion aller-retour vers le corps envoyé au serveur.

/** Crée un nouveau brouillon de sortie vide. */
export function createDraft(learner, { id, date, items = [] }) {
  return { learner, id, date, startedAt: null, minutes: '', km: '', tags: [], note: '', items };
}

/** Convertit un brouillon en corps de requête pour l'enregistrement d'une sortie. */
export function draftToBody(draft) {
  return {
    id: draft.id,
    date: draft.date,
    minutes: draft.minutes,
    km: draft.km,
    tags: draft.tags,
    note: draft.note,
    remarks: draft.items.filter((x) => x.level || x.text.trim()),
  };
}

/** Reconstruit un brouillon à partir d'une sortie refusée par le serveur. */
export function bodyToDraft(learner, body) {
  const { remarks = [], ...rest } = body;
  return {
    ...createDraft(learner, { id: rest.id, date: rest.date, items: remarks }),
    ...rest,
    learner,
    startedAt: null,
    items: remarks,
  };
}

/** Vrai si le brouillon contient des données saisies ou un chrono en marche. */
export function draftHasContent(draft) {
  if (!draft) return false;
  return Boolean(
    draft.startedAt ||
    String(draft.minutes ?? '').trim() ||
    String(draft.km ?? '').trim() ||
    String(draft.note ?? '').trim() ||
    draft.tags?.length ||
    draft.items?.some((it) => it.level || String(it.text ?? '').trim())
  );
}
