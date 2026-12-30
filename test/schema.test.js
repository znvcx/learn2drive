import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

test('les suppressions en cascade ne relisent pas toute une table', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../src/db/schema.sql', import.meta.url), 'utf8'));
  const plan = (sql) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(1).map((r) => r.detail).join(' ; ');
  assert.match(plan('SELECT id FROM lessons WHERE parent_id = ?'), /lessons_parent/);
  assert.match(plan('SELECT id FROM remarks WHERE drive_id = ?'), /remarks_drive/);
  db.close();
});
