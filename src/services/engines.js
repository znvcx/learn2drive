// Moteurs IA : ceux des parents, qui servent à toute leur famille, et ceux de l'instance (administration).
import { q, tx, now, uuid } from '../db/index.js';
import { encrypt, tryDecrypt, engineKeyContext, keyHint } from '../lib/crypto.js';
import { HttpError, cleanText } from '../lib/util.js';
import { assertPublicUrl } from '../lib/net.js';
import { PROVIDERS, completeJSON, LLMError, providerName } from '../llm/index.js';
import { listModels } from '../llm/models.js';
import { priceFor, costOf, refreshPrices } from '../llm/pricing.js';
import { getSetting } from './settings.js';

const ownerClause = (userId) => (userId == null ? ['user_id IS NULL', []] : ['user_id = ?', [userId]]);

export function listEngines(userId) {
  const [w, p] = ownerClause(userId);
  const rows = q.all(`SELECT * FROM ai_engines WHERE ${w} ORDER BY is_default DESC, id`, ...p);
  // En arrière-plan : un moteur utilisé garde un tarif à jour, une instance sans IA n'appelle personne.
  if (rows.length) refreshPrices();
  return rows;
}

export function publicEngine(row) {
  return {
    id: row.uuid,
    provider: row.provider,
    providerLabel: providerName(row.provider),
    model: row.model,
    label: row.label || `${providerName(row.provider)}, ${row.model}`,
    customLabel: row.label || null,
    keyHint: row.key_hint,
    baseUrl: row.provider === 'openai_compatible' ? row.base_url : null,
    isDefault: !!row.is_default,
    status: row.status,
    lastError: row.last_error,
    lastErrorAt: row.last_error_at,
    price: priceFor(row),
  };
}

function toAI(row) {
  return { id: row.id, uuid: row.uuid, provider: row.provider, model: row.model, baseUrl: row.base_url, apiKey: tryDecrypt(row.api_key_enc, engineKeyContext(row.uuid)), row };
}

function findOwned(userId, engineUuid) {
  const [w, p] = ownerClause(userId);
  const row = q.one(`SELECT * FROM ai_engines WHERE uuid = ? AND ${w}`, String(engineUuid), ...p);
  if (!row) throw new HttpError(404, 'Moteur introuvable.');
  return row;
}

/**
 * Modèles disponibles pour une clé en cours de saisie, ou pour celle d'un moteur déjà enregistré.
 * La clé enregistrée ne part que vers l'adresse pour laquelle elle a été donnée.
 */
export async function availableModels(userId, body) {
  const provider = String(body.provider ?? '');
  if (!PROVIDERS[provider]) throw new HttpError(400, 'Choisis un fournisseur dans la liste.');
  const custom = provider === 'openai_compatible';
  const baseUrl = custom ? cleanText(body.baseUrl, 300) : null;
  if (custom && !baseUrl) throw new HttpError(400, "Indique d'abord l'adresse du serveur.");
  let apiKey = cleanText(body.apiKey, 400);
  if (!apiKey && body.engine) {
    const row = findOwned(userId, body.engine);
    if (row.provider === provider && (!custom || row.base_url === baseUrl)) apiKey = tryDecrypt(row.api_key_enc, engineKeyContext(row.uuid)) || '';
  }
  if (!apiKey && !custom && provider !== 'openrouter') throw new HttpError(400, "Colle d'abord la clé API du fournisseur.");
  try {
    return await listModels({ provider, apiKey, baseUrl });
  } catch (err) {
    throw err instanceof LLMError ? new HttpError(400, err.message) : err;
  }
}

async function validate(body, existing) {
  const provider = String(body.provider ?? existing?.provider ?? '');
  if (!PROVIDERS[provider]) throw new HttpError(400, 'Choisis un fournisseur dans la liste.');
  const model = cleanText(body.model ?? existing?.model ?? PROVIDERS[provider].models[0] ?? '', 120);
  if (!model) throw new HttpError(400, 'Indique le nom du modèle.');
  let baseUrl = null;
  if (provider === 'openai_compatible') {
    baseUrl = cleanText(body.baseUrl ?? existing?.base_url ?? '', 300);
    if (!baseUrl) throw new HttpError(400, "Indique l'adresse du serveur (ex. https://mon-serveur/v1).");
    await assertPublicUrl(baseUrl);
  }
  const apiKey = body.apiKey === undefined ? undefined : cleanText(body.apiKey, 400);
  if (!existing && !apiKey && provider !== 'openai_compatible') throw new HttpError(400, 'Colle la clé API du fournisseur.');
  const price = (v) => {
    const s = String(v ?? '').trim();
    if (!s) return null;
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? n : null;
  };
  return {
    provider,
    model,
    baseUrl,
    apiKey,
    label: body.label === undefined ? existing?.label ?? null : cleanText(body.label, 60) || null,
    priceIn: body.priceIn === undefined ? existing?.price_in ?? null : price(body.priceIn),
    priceOut: body.priceOut === undefined ? existing?.price_out ?? null : price(body.priceOut),
  };
}

function engineCount(userId) {
  const [w, p] = ownerClause(userId);
  return q.one(`SELECT COUNT(*) AS n FROM ai_engines WHERE ${w}`, ...p).n;
}

export async function addEngine(userId, body) {
  if (engineCount(userId) >= 12) throw new HttpError(400, 'Douze moteurs au maximum.');
  const v = await validate(body);
  const id = uuid();
  return tx(() => {
    const count = engineCount(userId);
    if (count >= 12) throw new HttpError(400, 'Douze moteurs au maximum.');
    const first = count === 0;
    q.run(
      `INSERT INTO ai_engines (uuid, user_id, provider, model, label, api_key_enc, key_hint, base_url, is_default, price_in, price_out)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      userId,
      v.provider,
      v.model,
      v.label,
      v.apiKey ? encrypt(v.apiKey, engineKeyContext(id)) : null,
      v.apiKey ? keyHint(v.apiKey) : null,
      v.baseUrl,
      first || body.isDefault ? 1 : 0,
      v.priceIn,
      v.priceOut
    );
    if (body.isDefault && !first) setDefault(userId, id);
    return publicEngine(q.one('SELECT * FROM ai_engines WHERE uuid = ?', id));
  });
}

export async function updateEngine(userId, engineUuid, body) {
  const row = findOwned(userId, engineUuid);
  const v = await validate(body, row);
  const keyChanged = v.apiKey !== undefined && v.apiKey !== '';
  return tx(() => {
    const current = findOwned(userId, engineUuid);
    // La clé enregistrée ne suit pas un changement de fournisseur ou d'adresse.
    const moved = v.provider !== current.provider || v.baseUrl !== current.base_url;
    if (moved && !keyChanged && v.provider !== 'openai_compatible') throw new HttpError(400, 'Colle la clé API du nouveau fournisseur.');
    q.run(
      `UPDATE ai_engines SET provider = ?, model = ?, label = ?, base_url = ?, price_in = ?, price_out = ?,
         api_key_enc = ?, key_hint = ?, status = 'ok', last_error = NULL WHERE id = ?`,
      v.provider,
      v.model,
      v.label,
      v.baseUrl,
      v.priceIn,
      v.priceOut,
      keyChanged ? encrypt(v.apiKey, engineKeyContext(current.uuid)) : moved ? null : current.api_key_enc,
      keyChanged ? keyHint(v.apiKey) : moved ? null : current.key_hint,
      current.id
    );
    if (body.isDefault) setDefault(userId, current.uuid);
    return publicEngine(q.one('SELECT * FROM ai_engines WHERE id = ?', current.id));
  });
}

export function setDefault(userId, engineUuid) {
  const row = findOwned(userId, engineUuid);
  const [w, p] = ownerClause(userId);
  tx(() => {
    q.run(`UPDATE ai_engines SET is_default = 0 WHERE ${w}`, ...p);
    q.run('UPDATE ai_engines SET is_default = 1 WHERE id = ?', row.id);
  });
}

export function removeEngine(userId, engineUuid) {
  tx(() => {
    const row = findOwned(userId, engineUuid);
    q.run('DELETE FROM ai_engines WHERE id = ?', row.id);
    if (row.is_default) {
      const [w, p] = ownerClause(userId);
      q.run(`UPDATE ai_engines SET is_default = 1 WHERE id = (SELECT id FROM ai_engines WHERE ${w} ORDER BY id LIMIT 1)`, ...p);
    }
  });
}

/** Essai réel d'un moteur : une petite question, réponse JSON attendue. */
export async function testEngine(userId, engineUuid) {
  const row = findOwned(userId, engineUuid);
  const ai = toAI(row);
  if (!ai.apiKey && row.provider !== 'openai_compatible') throw new HttpError(400, 'La clé de ce moteur est illisible : saisis-la à nouveau.');
  const started = Date.now();
  try {
    const { data, usage } = await completeJSON(ai, {
      system: 'Tu réponds uniquement en JSON.',
      prompt: 'Donne un conseil très court à une personne qui apprend à conduire. Réponds {"title": "..."}.',
      maxTokens: 200,
    });
    recordUsage({ userId: null, engine: row, kind: 'test', usage, instance: row.user_id == null });
    markOk(row.id);
    return { ok: true, ms: Date.now() - started, answer: String(data.title ?? '?').slice(0, 120) };
  } catch (err) {
    if (err.usage) recordUsage({ userId: null, engine: row, kind: 'test', usage: err.usage, instance: row.user_id == null });
    markError(row.id, err);
    throw new HttpError(400, err.message);
  }
}

export function markError(engineId, err) {
  q.run("UPDATE ai_engines SET status = 'error', last_error = ?, last_error_at = ? WHERE id = ?", String(err.message).slice(0, 300), now(), engineId);
}
export const markOk = (engineId) => q.run("UPDATE ai_engines SET status = 'ok', last_error = NULL, last_error_at = NULL WHERE id = ? AND status <> 'ok'", engineId);

export function recordUsage({ userId, engine, kind, usage, instance }) {
  if (!usage) return;
  const cost = costOf(priceFor(engine), usage.input || 0, usage.output || 0);
  q.run('INSERT INTO usage (user_id, engine_id, instance_ai, kind, input, output, cost) VALUES (?, ?, ?, ?, ?, ?, ?)', userId, engine.id, instance ? 1 : 0, kind, usage.input || 0, usage.output || 0, cost);
}

// ---------------------------------------------------------------- choix du moteur

/** Appels à l'IA faits aujourd'hui (UTC) par une personne sur les moteurs de l'instance. */
export const usedToday = (userId) => q.one("SELECT COUNT(*) AS n FROM usage WHERE user_id = ? AND instance_ai = 1 AND kind <> 'test' AND created_at >= date('now')", userId).n;

/** Ce que la famille a demandé à l'IA ce mois-ci. cost : null si aucun tarif n'est connu. */
export const familyUsage = (familyId) =>
  q.one("SELECT COUNT(*) AS count, SUM(cost) AS cost FROM usage WHERE user_id IN (SELECT id FROM users WHERE family_id = ?) AND kind <> 'test' AND created_at >= date('now', 'start of month')", familyId);

export const instanceSpendThisMonth = () => q.one("SELECT COALESCE(SUM(cost), 0) AS c FROM usage WHERE instance_ai = 1 AND created_at >= date('now', 'start of month')").c;

// Appels en cours sur les moteurs de l'instance : réservés avant l'envoi pour bloquer les dépassements simultanés.
const pendingByUser = new Map();
let pendingInstance = 0;
let pendingBudget = 0;
let pendingUnknown = 0;

const avgInstanceCost = () =>
  q.one("SELECT AVG(cost) AS c FROM usage WHERE instance_ai = 1 AND cost > 0 AND created_at >= date('now', 'start of month')").c;

function checkInstanceLimits(user, includePending) {
  if (user.role === 'admin') return null;
  const quota = getSetting('dailyQuota');
  const userPending = includePending ? pendingByUser.get(user.id) || 0 : 0;
  if (quota > 0 && usedToday(user.id) + userPending >= quota) return 'quota';
  const budget = getSetting('monthlyBudget');
  if (budget > 0) {
    const spent = instanceSpendThisMonth();
    if (spent >= budget) return 'budget';
    if (includePending && pendingInstance > 0 && (pendingUnknown > 0 || spent + pendingBudget >= budget)) return 'budget';
  }
  return null;
}

/**
 * Moteurs à essayer, dans l'ordre, pour un parent : les siens, ceux des autres parents de la famille,
 * puis ceux de l'instance, si elle les partage et que le quota du jour et le budget du mois le permettent.
 * Renvoie { chain, instance, reason } ; chain vide = pas d'IA (reason dit pourquoi).
 */
export function enginesFor(user, { includePending = false } = {}) {
  const ready = (rows) => rows.map(toAI).filter((a) => a.apiKey || a.provider === 'openai_compatible');
  const sortOk = (rows) => [...rows].sort((a, b) => (a.status === 'ok' ? 0 : 1) - (b.status === 'ok' ? 0 : 1));
  const family = user.family_id
    ? q.all("SELECT id FROM users WHERE family_id = ? AND kind = 'parent' AND disabled = 0 AND id <> ? ORDER BY id", user.family_id, user.id).flatMap((u) => listEngines(u.id))
    : [];
  const own = ready(sortOk([...listEngines(user.id), ...family]));
  if (own.length) return { chain: own, instance: false, reason: null };
  if (user.role !== 'admin' && !getSetting('shareEngines')) return { chain: [], instance: false, reason: 'none' };
  const shared = ready(sortOk(listEngines(null)));
  if (!shared.length) return { chain: [], instance: true, reason: 'none' };
  const reason = checkInstanceLimits(user, includePending);
  if (reason) return { chain: [], instance: true, reason };
  return { chain: shared, instance: true, reason: null };
}

/** Comme enginesFor, mais réserve un créneau sur les moteurs de l'instance jusqu'à l'appel de release(). */
export function reserveEngines(user) {
  const res = enginesFor(user, { includePending: true });
  if (!res.chain.length || !res.instance || user.role === 'admin') return { ...res, release() {} };
  const est = avgInstanceCost();
  const userId = user.id;
  pendingByUser.set(userId, (pendingByUser.get(userId) || 0) + 1);
  pendingInstance += 1;
  if (est == null) pendingUnknown += 1;
  else pendingBudget += est;
  let released = false;
  return {
    ...res,
    release() {
      if (released) return;
      released = true;
      const next = (pendingByUser.get(userId) || 0) - 1;
      if (next > 0) pendingByUser.set(userId, next);
      else pendingByUser.delete(userId);
      pendingInstance -= 1;
      if (pendingInstance === 0) {
        pendingBudget = 0;
        pendingUnknown = 0;
      } else if (est == null) {
        pendingUnknown -= 1;
      } else {
        pendingBudget = Math.max(0, pendingBudget - est);
      }
    },
  };
}

/** Appelle le premier moteur qui répond ; les suivants servent de relais si un fournisseur est en panne. */
export async function callChain(chain, { userId, instance, kind }, request) {
  let lastErr;
  for (const ai of chain) {
    try {
      const { data, usage } = await completeJSON(ai, request);
      recordUsage({ userId, engine: ai.row, kind, usage, instance });
      markOk(ai.id);
      return data;
    } catch (err) {
      if (err.usage) recordUsage({ userId, engine: ai.row, kind, usage: err.usage, instance });
      lastErr = err;
      if (err instanceof LLMError && (err.fatal || err.status === 429)) markError(ai.id, err);
      console.warn(`[ia] ${ai.provider}/${ai.model} (${kind}) : ${err.status ? `HTTP ${err.status}` : err.name || 'erreur'}`);
    }
  }
  throw lastErr || new LLMError('Aucun moteur IA disponible.');
}
