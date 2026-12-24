// Usage: node tests/check-content.mjs <file.json> [--local]
// Validates a content file (or a partial one) with the same rules as the unit test.
import { readFileSync } from 'node:fs';
import { normalize, buildMatcher } from '../src/core/match.js';
const [file, flag] = process.argv.slice(2);
const local = flag === '--local';
const min = local ? { answers: 15, superRare: 4 } : { answers: 30, superRare: 8 };
const TIERS = new Set(['common', 'okay', 'rare', 'superRare']);
const data = JSON.parse(readFileSync(file, 'utf8'));
const problems = [];
const ids = new Set();
for (const p of data) {
  if (!p.id || !p.prompt || !Array.isArray(p.answers)) { problems.push(`bad prompt object ${p.id}`); continue; }
  if (ids.has(p.id)) problems.push(`duplicate prompt id ${p.id}`);
  ids.add(p.id);
  if (p.answers.length < (p.minAnswers ?? min.answers)) problems.push(`${p.id}: only ${p.answers.length} answers`);
  const owner = new Map(); const aids = new Set(); let sr = 0;
  for (const a of p.answers) {
    if (!TIERS.has(a.tier)) problems.push(`${p.id}/${a.id}: bad tier ${a.tier}`);
    if (a.tier === 'superRare') sr++;
    if (aids.has(a.id)) problems.push(`${p.id}: duplicate answer id ${a.id}`);
    aids.add(a.id);
    for (const k of new Set([a.name, ...(a.aliases || [])].map(normalize))) {
      if (owner.has(k) && owner.get(k) !== a.id) problems.push(`${p.id}: "${k}" belongs to both ${owner.get(k)} and ${a.id}`);
      owner.set(k, a.id);
    }
  }
  if (sr < min.superRare) problems.push(`${p.id}: only ${sr} superRare`);
  const m = buildMatcher(p);
  for (const a of p.answers) {
    const r = m(a.name);
    if (!r.ok || r.answer.id !== a.id) problems.push(`${p.id}: "${a.name}" does not match itself`);
  }
  for (const r of p.reject || []) { const x = m(r); if (x.ok) problems.push(`${p.id}: reject "${r}" matches ${x.answer.id}`); }
}
const n = data.reduce((s, p) => s + (p.answers?.length || 0), 0);
console.log(`${data.length} prompts, ${n} answers`);
if (problems.length) { console.log('PROBLEMS:\n' + problems.join('\n')); process.exit(1); }
console.log('OK');
