import { test } from 'node:test';
import assert from 'node:assert/strict';
import { masker } from '../src/services/ai.js';

test('masker : masque les variantes (accents, apostrophes, espace/trait d’union, parties d’un prénom composé)', () => {
  const m1 = masker('Noé');
  assert.equal(m1('Noé, noe et NOE ont bien roulé.'), 'l’élève, l’élève et l’élève ont bien roulé.');
  assert.equal(m1('Noel et Noéline ne sont pas concernés.'), 'Noel et Noéline ne sont pas concernés.');

  const m2 = masker('Jean-Luc');
  assert.equal(m2('Jean-Luc et jean luc ont conduit, puis Luc seul.'), 'l’élève et l’élève ont conduit, puis l’élève seul.');
  assert.equal(m2('Lucien et Jeanne ne sont pas masqués.'), 'Lucien et Jeanne ne sont pas masqués.');

  const m3 = masker("O'Connor");
  assert.equal(m3("O’Connor a bien freiné, o'connor aussi."), 'l’élève a bien freiné, l’élève aussi.');

  const m4 = masker('Paul');
  assert.equal(m4("Paul regarde par-dessus l'épaule."), "l’élève regarde par-dessus l'épaule.");

  const m5 = masker('Anne-de-Grace');
  assert.equal(m5('Anne-de-Grace a fait un créneau de nuit avec Anne.'), 'l’élève a fait un créneau de nuit avec l’élève.');
});
