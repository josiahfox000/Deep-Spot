function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Never-played prompts first (random order), then the ones played longest ago.
// `history` maps prompt id -> when it was last played; it survives across nights.
const byAge = (arr, history) => shuffle(arr).sort((a, b) => (history[a.id] || 0) - (history[b.id] || 0));

// Picks n prompts not in `used` (a Set of ids, mutated) — tonight's prompts never repeat
// until the category runs dry; then repeats=true and the oldest-played come back first.
// Records each pick in `history` (mutated) at time `now`.
export function pickPrompts(pool, used, n = 7, exclude = new Set(), history = {}, now = Date.now()) {
  const fresh = byAge(pool.filter((p) => !used.has(p.id) && !exclude.has(p.id)), history);
  const picked = fresh.slice(0, n);
  let repeats = false;
  if (picked.length < n) {
    repeats = true;
    const ids = new Set(picked.map((p) => p.id));
    const old = byAge(pool.filter((p) => !ids.has(p.id) && !exclude.has(p.id)), history);
    picked.push(...old.slice(0, n - picked.length));
  }
  picked.forEach((p) => { used.add(p.id); history[p.id] = now; });
  return { prompts: picked, repeats };
}
