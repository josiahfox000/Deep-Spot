function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Picks n prompts not in `used` (a Set of ids, mutated). When the pool runs dry,
// the remaining slots are filled from already-used prompts and repeats=true.
export function pickPrompts(pool, used, n = 7, exclude = new Set()) {
  const fresh = shuffle(pool.filter((p) => !used.has(p.id) && !exclude.has(p.id)));
  const picked = fresh.slice(0, n);
  let repeats = false;
  if (picked.length < n) {
    repeats = true;
    const ids = new Set(picked.map((p) => p.id));
    const old = shuffle(pool.filter((p) => !ids.has(p.id) && !exclude.has(p.id)));
    picked.push(...old.slice(0, n - picked.length));
  }
  picked.forEach((p) => used.add(p.id));
  return { prompts: picked, repeats };
}
