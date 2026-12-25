import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDate } from '../src/lib/util.js';

test('validation de date : vérifie la valeur entière', () => {
  assert.throws(() => cleanDate('2024-02-29suite'), { status: 400 });
  assert.throws(() => cleanDate('2023-02-29'), { status: 400 });
  assert.equal(cleanDate(' 2024-02-29 '), '2024-02-29');
  assert.equal(cleanDate(''), null);
});
