import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, buildMatcher } from '../../src/core/match.js';

const prompt = {
  id: 'lotr-hobbits', prompt: 'Name a hobbit',
  answers: [
    { id: 'frodo', name: 'Frodo Baggins', tier: 'common', aliases: ['frodo', 'frodo baggins'] },
    { id: 'drogo', name: 'Drogo Baggins', tier: 'superRare', aliases: ['drogo', 'drogo baggins'] },
    { id: 'sam', name: 'Samwise Gamgee', tier: 'common', aliases: ['sam', 'samwise', 'samwise gamgee'] },
    { id: 'shire', name: 'The Shire', tier: 'okay', aliases: ['shire'] },
    { id: 'lobelia', name: 'Lobelia Sackville-Baggins', tier: 'rare', aliases: ['lobelia', 'lobelia sackville baggins'] },
    { id: 'merlot', name: 'Merlot', tier: 'common', aliases: ['merlot'] },
    { id: 'hobbit', name: 'Hobbit', tier: 'common', aliases: ['hobbit'] },
  ],
  reject: ['merlo'],
};
const match = buildMatcher(prompt);

test('normalize strips case, accents, punctuation, articles, plurals', () => {
  assert.equal(normalize('  The Shire! '), 'shire');
  assert.equal(normalize('Éowyn'), 'eowyn');
  assert.equal(normalize('Sackville-Baggins'), 'sackville baggins');
  assert.equal(normalize('Hobbits'), 'hobbits');
});

test('exact and alias matches', () => {
  assert.equal(match('The Shire').answer.id, 'shire');
  assert.equal(match('Samwise').answer.id, 'sam');
  assert.equal(match('hobbits').answer.id, 'hobbit');
  assert.equal(match('Lobelia Sackville-Baggins').answer.id, 'lobelia');
});

test('typo tolerance by length', () => {
  assert.equal(match('frodoo').answer.id, 'frodo');
  assert.equal(match('samwyse').answer.id, 'sam');
  assert.equal(match('sma').ok, false); // short words must be exact
});

test('look-alike answers never cross-match', () => {
  // "frogo" is 1 edit from both frodo and drogo -> ambiguous -> red X
  assert.equal(match('frogo').ok, false);
  assert.equal(match('drogo').answer.id, 'drogo');
  assert.equal(match('frodo').answer.id, 'frodo');
});

test('plural fallback never merges distinct names', () => {
  const m = buildMatcher({ answers: [
    { id: 'anna', name: 'Anna', tier: 'rare', aliases: ['anna'] },
    { id: 'annas', name: 'Annas', tier: 'superRare', aliases: ['annas'] },
    { id: 'peach', name: 'Peach', tier: 'common', aliases: ['peach'] },
    { id: 'cherry', name: 'Cherry', tier: 'common', aliases: ['cherry'] },
  ] });
  assert.equal(m('cherries').answer.id, 'cherry');
  assert.equal(m('Annas').answer.id, 'annas');
  assert.equal(m('anna').answer.id, 'anna');
  assert.equal(m('peaches').answer.id, 'peach');
});

test('reject list blocks near-misses', () => {
  assert.equal(match('merlo').ok, false);
  assert.equal(match('nonsense words').ok, false);
  assert.equal(match('').ok, false);
});

test('a reject never blocks a one-letter typo of a real answer', () => {
  const m = buildMatcher({ id: 't', prompt: 'x', answers: [
    { id: 'rivendell', name: 'Rivendell', tier: 'common', aliases: [] },
  ], reject: ['rivendale'] });
  assert.equal(m('rivendall').answer.id, 'rivendell');
  assert.equal(m('rivendale').ok, false);
});
