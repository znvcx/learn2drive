import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LLMError, readJSON } from '../src/llm/errors.js';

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
