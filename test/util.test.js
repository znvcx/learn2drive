import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanDate, cleanNumber } from '../src/lib/util.js';

test('validation de date : vérifie la valeur entière', () => {
  assert.throws(() => cleanDate('2024-02-29suite'), { status: 400 });
  assert.throws(() => cleanDate('2023-02-29'), { status: 400 });
  assert.equal(cleanDate(' 2024-02-29 '), '2024-02-29');
  assert.equal(cleanDate(''), null);
});

test('validation de nombre : virgule et espaces seuls', () => {
  assert.equal(cleanNumber('', 0, 100, 1), null);
  assert.equal(cleanNumber('   ', 0, 100, 1), null);
  assert.equal(cleanNumber(0, 0, 100, 0), 0);
  assert.equal(cleanNumber(' 18,5 ', 0, 100, 1), 18.5);
  assert.throws(() => cleanNumber('abc', 0, 100, 0), { status: 400 });
});
