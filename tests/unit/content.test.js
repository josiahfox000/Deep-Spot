import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { normalize, buildMatcher } from '../../src/core/match.js';

const TIERS = new Set(['common', 'okay', 'rare', 'superRare']);
const CATS = ['bible', 'general', 'sports', 'lotr', 'disney', 'ferndale', 'disneymovies', 'marvel', 'christmas', 'sports8090', 'music8090', 'canada', 'ushistory', 'cahistory', 'ragnarok', 'fifties'];
// Local categories have smaller answer pools, so they use relaxed minimums.
const MINS = { ferndale: { prompts: 12, answers: 15, superRare: 4 }, ragnarok: { prompts: 12, answers: 15, superRare: 4 } };
const DEFAULT_MINS = { prompts: 25, answers: 30, superRare: 8 };

for (const cat of CATS) {
  const file = new URL(`../../content/${cat}.json`, import.meta.url);
  test(`${cat}.json is valid`, { skip: !existsSync(file) && 'not generated yet' }, () => {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const min = MINS[cat] || DEFAULT_MINS;
    assert.ok(Array.isArray(data) && data.length >= min.prompts, `${cat}: expected ~30 prompts, got ${data.length}`);
    const ids = new Set();
    const problems = [];
    for (const p of data) {
      assert.ok(p.id && p.prompt, `${cat}: prompt missing id/prompt`);
      assert.ok(!ids.has(p.id), `${cat}: duplicate prompt id ${p.id}`);
      ids.add(p.id);
      if (p.answers.length < (p.minAnswers ?? min.answers)) problems.push(`${p.id}: only ${p.answers.length} answers`);
      const keyOwner = new Map();
      const aids = new Set();
      let superRare = 0;
      for (const a of p.answers) {
        assert.ok(TIERS.has(a.tier), `${p.id}/${a.id}: bad tier ${a.tier}`);
        if (a.tier === 'superRare') superRare++;
        assert.ok(!aids.has(a.id), `${p.id}: duplicate answer id ${a.id}`);
        aids.add(a.id);
        for (const k of new Set([a.name, ...(a.aliases || [])].map(normalize))) {
          if (keyOwner.has(k) && keyOwner.get(k) !== a.id) problems.push(`${p.id}: "${k}" belongs to both ${keyOwner.get(k)} and ${a.id}`);
          keyOwner.set(k, a.id);
        }
      }
      if (superRare < min.superRare) problems.push(`${p.id}: only ${superRare} superRare`);
      // every answer's own name must match itself
      const m = buildMatcher(p);
      for (const a of p.answers) {
        const r = m(a.name);
        if (!r.ok || r.answer.id !== a.id) problems.push(`${p.id}: "${a.name}" does not match itself (${r.ok ? r.answer.id : 'no match'})`);
      }
    }
    assert.deepEqual(problems, [], problems.join('\n'));
  });
}
