import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LLMError, readJSON } from '../src/llm/errors.js';
import { complete as completeOpenAI } from '../src/llm/providers/openai.js';
import { complete as completeGemini } from '../src/llm/providers/gemini.js';

test('readJSON : renvoie le JSON valide ou une LLMError lisible si la réponse est illisible', async () => {
  const ok = new Response('{"ok":true}', { status: 200 });
  assert.deepEqual(await readJSON('openai', ok), { ok: true });

  const html = new Response('<!doctype html><html><body>Portail</body></html>', { status: 200 });
  await assert.rejects(() => readJSON('openai_compatible', html), (err) => {
    assert.ok(err instanceof LLMError);
    assert.equal(err.provider, 'openai_compatible');
    assert.match(err.message, /JSON attendu/);
    return true;
  });

  const aborted = { json: async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); } };
  await assert.rejects(() => readJSON('openai', aborted), (err) => err.name === 'TimeoutError' && !(err instanceof LLMError));
});

test('OpenAI et Gemini : finish_reason/finishReason lèvent une LLMError badOutput avec usage', async (t) => {
  let reply;
  t.mock.method(globalThis, 'fetch', async () => Response.json(reply));

  reply = { choices: [{ finish_reason: 'length', message: { content: '{"a":' } }], usage: { prompt_tokens: 10, completion_tokens: 20 } };
  await assert.rejects(
    () => completeOpenAI({ apiKey: 'k', model: 'gpt-4o', provider: 'openai' }, { system: 's', prompt: 'p', maxTokens: 100 }),
    (err) => err instanceof LLMError && err.badOutput && /longueur/.test(err.message) && err.usage.input === 10 && err.usage.output === 20
  );

  reply = { choices: [{ finish_reason: 'content_filter', message: { content: '' } }], usage: { prompt_tokens: 5, completion_tokens: 0 } };
  await assert.rejects(
    () => completeOpenAI({ apiKey: 'k', model: 'gpt-4o', provider: 'openai' }, { system: 's', prompt: 'p', maxTokens: 100 }),
    (err) => err instanceof LLMError && err.badOutput && /refusé/.test(err.message) && err.usage.input === 5
  );

  reply = { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"a":' }] } }], usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 30, thoughtsTokenCount: 8 } };
  await assert.rejects(
    () => completeGemini({ apiKey: 'k', model: 'gemini-2.5-flash' }, { system: 's', prompt: 'p', maxTokens: 100 }),
    (err) => err instanceof LLMError && err.badOutput && /longueur/.test(err.message) && err.usage.input === 12 && err.usage.output === 38
  );

  reply = { candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }], usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 0 } };
  await assert.rejects(
    () => completeGemini({ apiKey: 'k', model: 'gemini-2.5-flash' }, { system: 's', prompt: 'p', maxTokens: 100 }),
    (err) => err instanceof LLMError && err.badOutput && /refusé/.test(err.message) && err.usage.input === 7
  );
});
