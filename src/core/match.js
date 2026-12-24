// Answer matching: normalize typed text, then find the one list answer it means.

export function normalize(s) {
  let t = String(s ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t.replace(/^(the|a|an) /, '');
}

// Loose form used only as a fallback: drops a plural s/es.
export function stem(t) {
  if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y';
  if (t.length > 4 && t.endsWith('es')) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1);
  return t;
}

export function levenshtein(a, b, max = Infinity) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function allowance(len) {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  return 2;
}

export function buildMatcher(prompt) {
  const exact = new Map();
  const stems = new Map(); // stem -> info, or null when two answers share it
  const fuzzy = [];
  for (const a of prompt.answers) {
    const info = { id: a.id, name: a.name, tier: a.tier };
    const keys = new Set([a.name, ...(a.aliases || [])].map(normalize).filter(Boolean));
    for (const k of keys) {
      if (!exact.has(k)) exact.set(k, info);
      const st = stem(k);
      if (stems.has(st) && stems.get(st)?.id !== info.id) stems.set(st, null);
      else stems.set(st, info);
      if (!a.noFuzzy) fuzzy.push([k, info]);
    }
  }
  const rejects = (prompt.reject || []).map(normalize).filter(Boolean);

  return function match(input) {
    const t = normalize(input);
    if (!t) return { ok: false };
    const hit = exact.get(t);
    if (hit) return { ok: true, answer: hit };
    const sh = stems.get(stem(t));
    if (sh) return { ok: true, answer: sh };
    // An exact reject always blocks. A near-reject only blocks when it's closer
    // than every real answer, so a typo of a correct answer is never blocked.
    if (rejects.includes(t)) return { ok: false };
    const nearReject = rejects.some((r) => levenshtein(t, r, 1) <= 1);
    const max = allowance(t.length);
    if (max === 0) return { ok: false };
    let best = max + 1;
    let found = new Map();
    for (const [k, info] of fuzzy) {
      if (allowance(k.length) === 0) continue;
      const d = levenshtein(t, k, max);
      if (d < best) { best = d; found = new Map([[info.id, info]]); }
      else if (d === best && d <= max) found.set(info.id, info);
    }
    if (nearReject && best > 1) return { ok: false };
    if (best <= max && found.size === 1) return { ok: true, answer: [...found.values()][0] };
    return { ok: false };
  };
}
