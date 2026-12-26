export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const jsonParse = (s, fallback) => {
  try {
    return s == null ? fallback : JSON.parse(s);
  } catch {
    return fallback;
  }
};

/** Texte libre venu du client ou d'une IA : chaîne, sans caractères de contrôle, bornée. */
export const cleanText = (v, max = 500) =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max);

/** Date AAAA-MM-JJ réelle, ou null si vide. Lève une erreur si elle est fausse. */
export function cleanDate(v, label = 'La date') {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const d = new Date(`${s}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) throw new HttpError(400, `${label} n'est pas valable.`);
  return s;
}

/** Nombre entre min et max, arrondi à `digits` décimales ; vide = null. Accepte la virgule. */
export function cleanNumber(v, min, max, digits = 0, label = 'Ce nombre') {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${label} doit être entre ${min} et ${max}.`);
  return Number(n.toFixed(digits));
}

/** Exécute des tâches asynchrones avec au plus `limit` en parallèle ; garde l'ordre des résultats. */
export async function pool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k], k);
    }
  });
  await Promise.all(workers);
  return out;
}
