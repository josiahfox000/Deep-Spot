export const TIER_POINTS = { common: 10, okay: 30, rare: 60, superRare: 100 };
export const TIER_LABEL = { common: 'COMMON', okay: 'OKAY', rare: 'RARE', superRare: 'SUPER RARE' };
// The host picks what an approved appeal is worth (one of the tier values).
export const APPEAL_CHOICES = [10, 30, 60, 100];
export const DUP_PENALTY = 10;

// locked: { pid: {id, tier} } -> { pid: {base, dup, total} }
export function scoreRound(locked) {
  const counts = {};
  for (const a of Object.values(locked)) counts[a.id] = (counts[a.id] || 0) + 1;
  const out = {};
  for (const [pid, a] of Object.entries(locked)) {
    const base = TIER_POINTS[a.tier] || 0;
    const dup = counts[a.id] > 1 ? DUP_PENALTY : 0;
    out[pid] = { base, dup, total: Math.max(0, base - dup) };
  }
  return out;
}
