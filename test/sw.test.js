import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

function loadSw({ putError }) {
  const listeners = new Map();
  const warnings = [];
  const cache = {
    async match() {
      return undefined;
    },
    async put() {
      throw putError;
    },
  };
  const self = {
    registration: { scope: 'https://example.test/app/' },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    skipWaiting() {},
    clients: { claim() {} },
  };
  const makeResponse = (body) => ({
    ok: true,
    type: 'basic',
    redirected: false,
    status: 200,
    body,
    clone() {
      return makeResponse(body);
    },
  });
  const context = {
    self,
    URL,
    AbortSignal,
    caches: {
      async open() {
        return cache;
      },
      async keys() {
        return [];
      },
    },
    fetch: async (req) => makeResponse(`ok:${req.url}`),
    console: {
      warn(...args) {
        warnings.push(args);
      },
    },
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(source, context, { filename: 'public/sw.js' });
  return { fetchHandler: listeners.get('fetch'), warnings };
}

test('service worker : gère les échecs de cache.put en networkFirst et cacheFirst', async () => {
  const putError = new Error('QuotaExceededError');
  const { fetchHandler, warnings } = loadSw({ putError });
  const unhandled = [];
  const onUnhandled = (err) => unhandled.push(err);
  process.on('unhandledRejection', onUnhandled);

  try {
    for (const url of [
      'https://example.test/app/css/app.css',
      'https://example.test/app/fonts/overpass.woff2',
    ]) {
      let responsePromise;
      const waited = [];
      const event = {
        request: { method: 'GET', url, mode: 'cors' },
        respondWith(p) {
          responsePromise = p;
        },
        waitUntil(p) {
          waited.push(p);
        },
      };
      fetchHandler(event);
      const res = await responsePromise;
      assert.equal(res.body, `ok:${url}`);
      assert.equal(waited.length, 1);
      await Promise.all(waited);
    }

    assert.equal(warnings.length, 2);
    assert.equal(warnings[0][1], putError);
    assert.equal(warnings[1][1], putError);
    assert.equal(unhandled.length, 0);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});
