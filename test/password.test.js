import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNewPassword } from '../src/lib/password.js';

test('validation de mot de passe : longueur et mots de passe refusés', () => {
  assert.throws(() => checkNewPassword(undefined), { status: 400 });
  assert.throws(() => checkNewPassword('court1234'), { status: 400 });
  assert.throws(() => checkNewPassword('a'.repeat(257)), { status: 400 });

  assert.throws(() => checkNewPassword('MotDePasse123'), { status: 400 });
  assert.throws(() => checkNewPassword('zzzzzzzzzz'), { status: 400 });
  assert.throws(() => checkNewPassword('AbcAbcAbcAbc'), { status: 400 });

  assert.throws(() => checkNewPassword('monCamille42', { email: 'Camille@exemple.org' }), { status: 400 });
  assert.throws(() => checkNewPassword('lea@exemple.org', { email: 'Lea@exemple.org' }), { status: 400 });
  assert.throws(() => checkNewPassword('alexandre!', { name: 'Alexandre!' }), { status: 400 });

  const longValid = 'x'.repeat(255) + '!';
  assert.equal(checkNewPassword(longValid), longValid);
  assert.equal(checkNewPassword('trois mots sans lien 42', { email: 'lea@exemple.org', name: 'Léa' }), 'trois mots sans lien 42');
});
