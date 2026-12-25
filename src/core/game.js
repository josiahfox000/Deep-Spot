// Deep Spot game engine. The TV page owns the state and runs every action
// through apply(state, action, now). The reducer mutates state and returns it.
import { buildMatcher, normalize } from './match.js';
import { scoreRound, TIER_POINTS, APPEAL_CHOICES, DUP_PENALTY } from './scoring.js';
import { pickPrompts } from './prompts.js';
import { COLORS } from './colors.js';

export const ROUNDS = 7;
export const PROMPT_MS = 30_000;
export const GET_READY_MS = 4_000;
export const GRACE_MS = 1_000;
export const APPEAL_MS = 15_000;
export const VOTE_MS = 20_000; // how long the other players get to vote on each appeal
export const MAX_PLAYERS = 20;
export const MAX_NAME = 10;

const matchers = new Map();
function matcherFor(prompt) {
  if (!matchers.has(prompt.id)) matchers.set(prompt.id, buildMatcher(prompt));
  return matchers.get(prompt.id);
}

export function createGame({ code, categories }) {
  return {
    code, categories, phase: 'lobby', category: null,
    used: {}, // category -> [prompt ids] played in this room
    history: {}, // prompt id -> last played time, kept on the laptop across nights
    prompts: [], round: 0, repeats: false,
    players: {}, order: [], rejected: {},
    startsAt: 0, endsAt: 0, paused: false, remaining: 0,
    entries: {}, results: null, appeals: {}, appealsEndsAt: 0,
    creatureRound: -1, seq: 0,
  };
}

const active = (s) => s.order.map((id) => s.players[id]).filter((p) => p && !p.waiting);

function startPrompt(s, now) {
  s.phase = 'prompt';
  s.startsAt = now + GET_READY_MS;
  s.endsAt = s.startsAt + PROMPT_MS;
  s.paused = false;
  s.entries = {};
  s.results = null;
  s.appeals = {};
}

function startGame(s, category, now) {
  const pool = s.categories[category];
  if (!pool || !pool.length || !active(s).length) return;
  s.category = category;
  const used = new Set(s.used[category] || []);
  s.history ||= {};
  const { prompts, repeats } = pickPrompts(pool, used, ROUNDS, new Set(), s.history, now);
  s.used[category] = [...used];
  s.prompts = prompts;
  s.repeats = repeats;
  s.round = 0;
  s.creatureRound = 3 + Math.floor(Math.random() * 3); // after prompt 4, 5 or 6 (0-based 3..5)
  for (const p of active(s)) p.depth = 0;
  startPrompt(s, now);
}

function entry(s, pid) {
  if (!s.entries[pid]) s.entries[pid] = { tries: 0, locked: null, text: '', lastRejected: '', feedback: null };
  return s.entries[pid];
}

function maybeReveal(s, now) {
  if (s.phase !== 'prompt' || s.paused) return;
  const players = active(s);
  const online = players.filter((p) => p.online);
  const allIn = online.length > 0 && online.every((p) => s.entries[p.pid]?.locked);
  if (allIn || now >= s.endsAt + GRACE_MS) reveal(s, now);
}

function reveal(s, now) {
  s.phase = 'reveal';
  s.seq++;
  const locked = {};
  for (const p of active(s)) {
    const e = s.entries[p.pid];
    if (e?.locked) locked[p.pid] = e.locked;
  }
  const scored = scoreRound(locked);
  s.results = {};
  for (const p of active(s)) {
    const e = s.entries[p.pid];
    const sc = scored[p.pid];
    s.results[p.pid] = sc
      ? { text: e.locked.name, typed: e.text, tier: e.locked.tier, base: sc.base, dup: sc.dup, total: sc.total, appeal: null }
      : { text: '', typed: e?.lastRejected || '', tier: null, base: 0, dup: 0, total: 0, appeal: null };
    p.depth += s.results[p.pid].total;
  }
}

function canAppeal(s, pid) {
  return s.phase === 'appeals' && eligibleToAppeal(s, pid);
}

function eligibleToAppeal(s, pid) {
  const r = s.results?.[pid];
  const e = s.entries[pid];
  return !!(r && r.total === 0 && !e?.locked && e?.lastRejected && !s.appeals[pid]);
}

// Players who may vote on `target`'s appeal: everyone else still in the game and connected.
function voters(s, target) {
  return active(s).filter((p) => p.pid !== target && p.online).map((p) => p.pid);
}

// Majority decides. More YES than NO votes wins; a tie or no votes at all denies it.
// The points are whichever amount the YES voters picked most (a tie goes to the lower amount).
export function tallyVotes(votes) {
  const vals = Object.values(votes || {});
  const yes = vals.filter((v) => v > 0);
  const no = vals.length - yes.length;
  if (yes.length <= no) return { yes: yes.length, no, passed: false, points: 0 };
  const counts = {};
  for (const v of yes) counts[v] = (counts[v] || 0) + 1;
  const points = APPEAL_CHOICES.filter((c) => counts[c])
    .sort((a, b) => counts[b] - counts[a] || a - b)[0];
  return { yes: yes.length, no, passed: true, points };
}

function closeVote(s, pid, now) {
  const ap = s.appeals[pid];
  if (!ap || ap.status !== 'pending') return;
  const t = tallyVotes(ap.votes);
  ap.status = t.passed ? 'yes' : 'no';
  ap.points = t.points;
  ap.tally = { yes: t.yes, no: t.no };
  s.appealsEndsAt = Math.max(s.appealsEndsAt, now + 4000); // let everyone see the result
  recomputeAppeals(s);
}

// Close any vote whose time is up, or that everyone allowed to vote has voted on.
function settleVotes(s, now, force = false) {
  for (const [pid, ap] of Object.entries(s.appeals)) {
    if (ap.status !== 'pending') continue;
    const eligible = voters(s, pid);
    const allIn = eligible.length > 0 && eligible.every((v) => v in ap.votes);
    if (force || allIn || now >= ap.voteEndsAt) closeVote(s, pid, now);
  }
}

function recomputeAppeals(s) {
  const yes = Object.entries(s.appeals).filter(([, a]) => a.status === 'yes');
  const counts = {};
  for (const [, a] of yes) counts[normalize(a.text)] = (counts[normalize(a.text)] || 0) + 1;
  for (const [pid, a] of Object.entries(s.appeals)) {
    const r = s.results[pid];
    const p = s.players[pid];
    if (!r || !p) continue;
    const old = r.total;
    if (a.status === 'yes') {
      r.appeal = 'yes';
      r.text = a.text;
      r.tier = 'appeal';
      r.base = a.points;
      r.dup = counts[normalize(a.text)] > 1 ? DUP_PENALTY : 0;
      r.total = Math.max(0, r.base - r.dup);
    } else {
      r.appeal = a.status;
      r.base = 0; r.dup = 0; r.total = 0; r.tier = null; r.text = '';
    }
    p.depth += r.total - old;
  }
}

function advance(s, now) {
  s.round++;
  if (s.round >= ROUNDS) {
    s.phase = 'finale';
    s.results = null;
    s.appeals = {};
    return;
  }
  startPrompt(s, now);
}

function endReveal(s, now) {
  if (s.phase !== 'reveal') return;
  if (active(s).some((p) => p.online && eligibleToAppeal(s, p.pid))) {
    s.phase = 'appeals';
    s.appealsEndsAt = now + APPEAL_MS;
  } else {
    advance(s, now);
  }
}

export function apply(s, a, now) {
  switch (a.type) {
    case 'join': {
      const name = String(a.name || '').trim().slice(0, MAX_NAME);
      const existing = s.players[a.pid];
      if (existing) { existing.online = true; break; }
      delete s.rejected[a.pid];
      if (!name) { s.rejected[a.pid] = 'name'; break; }
      if (Object.keys(s.players).length >= MAX_PLAYERS) { s.rejected[a.pid] = 'full'; break; }
      if (!COLORS.some((c) => c.id === a.color)) { s.rejected[a.pid] = 'color'; break; }
      if (Object.values(s.players).some((p) => p.color === a.color)) { s.rejected[a.pid] = 'color_taken'; break; }
      s.players[a.pid] = {
        pid: a.pid, name, color: a.color, helmet: a.helmet || 'brass',
        depth: 0, online: true, waiting: s.phase !== 'lobby',
      };
      s.order.push(a.pid);
      break;
    }
    case 'connected': {
      if (s.players[a.pid]) s.players[a.pid].online = a.online;
      maybeReveal(s, now);
      break;
    }
    case 'start':
      if (s.phase === 'lobby') startGame(s, a.category, now);
      break;
    case 'answer': {
      const p = s.players[a.pid];
      if (s.phase !== 'prompt' || s.paused || !p || p.waiting) break;
      if (now < s.startsAt || now > s.endsAt + GRACE_MS) break;
      const e = entry(s, a.pid);
      if (e.locked) break;
      const text = String(a.text || '').slice(0, 60);
      const m = matcherFor(s.prompts[s.round])(text);
      e.tries++;
      if (m.ok) {
        e.locked = m.answer;
        e.text = text;
        e.feedback = { n: e.tries, ok: true, text, name: m.answer.name };
      } else {
        e.lastRejected = text;
        e.feedback = { n: e.tries, ok: false, text };
      }
      maybeReveal(s, now);
      break;
    }
    case 'tick':
      if (s.phase === 'prompt') maybeReveal(s, now);
      else if (s.phase === 'appeals') {
        settleVotes(s, now);
        if (now >= s.appealsEndsAt && !Object.values(s.appeals).some((x) => x.status === 'pending')) advance(s, now);
      }
      break;
    case 'pause':
      if (s.phase === 'prompt' && !s.paused) {
        s.paused = true;
        s.remaining = { start: Math.max(0, s.startsAt - now), end: s.endsAt - now };
      }
      break;
    case 'resume':
      if (s.paused) {
        s.paused = false;
        s.startsAt = now + s.remaining.start;
        s.endsAt = now + s.remaining.end;
      }
      break;
    case 'skip': {
      if (s.phase !== 'prompt') break;
      const pool = s.categories[s.category];
      const used = new Set(s.used[s.category] || []);
      const exclude = new Set(s.prompts.map((p) => p.id));
      s.history ||= {};
      const { prompts } = pickPrompts(pool, used, 1, exclude, s.history, now);
      s.used[s.category] = [...used];
      if (prompts[0]) s.prompts[s.round] = prompts[0];
      startPrompt(s, now);
      break;
    }
    case 'kick': {
      if (!s.players[a.pid]) break;
      delete s.players[a.pid];
      delete s.entries[a.pid];
      delete s.appeals[a.pid];
      if (s.results) delete s.results[a.pid];
      s.order = s.order.filter((id) => id !== a.pid);
      s.rejected[a.pid] = 'kicked';
      maybeReveal(s, now);
      break;
    }
    case 'endReveal':
      endReveal(s, now);
      break;
    case 'appeal':
      if (canAppeal(s, a.pid)) {
        s.appeals[a.pid] = { text: s.entries[a.pid].lastRejected, status: 'pending', at: now, voteEndsAt: now + VOTE_MS, votes: {} };
        s.appealsEndsAt = Math.max(s.appealsEndsAt, now + 3000);
      }
      break;
    case 'vote': {
      // a.pid = the voter, a.target = whose appeal, a.points = 0 for NO or 10/30/60/100 for YES
      const ap = s.appeals[a.target];
      if (s.phase !== 'appeals' || !ap || ap.status !== 'pending') break;
      if (!voters(s, a.target).includes(a.pid)) break;
      if (a.points !== 0 && !APPEAL_CHOICES.includes(a.points)) break;
      ap.votes[a.pid] = a.points;
      settleVotes(s, now);
      break;
    }
    case 'next':
      // Host's skip: first closes any open votes with what's been cast, then moves on.
      if (s.phase !== 'appeals') break;
      if (Object.values(s.appeals).some((x) => x.status === 'pending')) settleVotes(s, now, true);
      else advance(s, now);
      break;
    case 'newGame':
      s.phase = 'lobby';
      s.results = null; s.entries = {}; s.appeals = {}; s.prompts = []; s.round = 0; s.paused = false;
      for (const p of Object.values(s.players)) { p.waiting = false; p.depth = 0; }
      break;
  }
  return s;
}

export function publicView(s, now) {
  const prompt = s.prompts[s.round];
  const showPrompt = ['prompt', 'reveal', 'appeals'].includes(s.phase) && prompt;
  return {
    code: s.code, phase: s.phase, category: s.category,
    round: s.round, rounds: ROUNDS, repeats: s.repeats,
    prompt: showPrompt ? { text: prompt.prompt, note: prompt.note || '' } : null,
    startsAt: s.startsAt, endsAt: s.endsAt, paused: s.paused,
    pausedLeft: s.paused ? s.remaining.end : 0,
    appealsEndsAt: s.appealsEndsAt, seq: s.seq, creatureRound: s.creatureRound,
    players: s.order.map((id) => s.players[id]).filter(Boolean).map((p) => ({
      pid: p.pid, name: p.name, color: p.color, helmet: p.helmet, depth: p.depth,
      online: p.online, waiting: p.waiting, locked: !!s.entries[p.pid]?.locked,
    })),
    takenColors: Object.values(s.players).map((p) => p.color),
    results: s.results,
    appeals: Object.entries(s.appeals).map(([pid, x]) => ({
      pid, text: x.text, status: x.status, points: x.points || 0, at: x.at, voteEndsAt: x.voteEndsAt,
      voted: Object.keys(x.votes || {}).length, eligible: x.status === 'pending' ? voters(s, pid).length : 0,
      tally: x.tally || null,
    })),
  };
}

export function privateView(s, pid) {
  const p = s.players[pid];
  const e = s.entries[pid];
  const ranked = active(s).slice().sort((a, b) => b.depth - a.depth);
  return {
    joined: !!p,
    error: s.rejected[pid] || null,
    waiting: !!p?.waiting,
    depth: p?.depth || 0,
    rank: p ? ranked.findIndex((x) => x.pid === pid) + 1 : 0,
    entry: {
      locked: !!e?.locked, lockedName: e?.locked?.name || '', tries: e?.tries || 0,
      feedback: e?.feedback || null,
    },
    result: s.results?.[pid] || null,
    canAppeal: canAppeal(s, pid),
    appeal: s.appeals[pid] ? { text: s.appeals[pid].text, status: s.appeals[pid].status, points: s.appeals[pid].points || 0, tally: s.appeals[pid].tally || null } : null,
    // other players' appeals this player can vote on, with their current vote (null = not yet)
    votes: s.phase === 'appeals' ? Object.entries(s.appeals)
      .filter(([target, x]) => target !== pid && (x.status !== 'pending' || voters(s, target).includes(pid)))
      .map(([target, x]) => ({
        target, name: s.players[target]?.name || '', text: x.text, status: x.status, points: x.points || 0,
        voteEndsAt: x.voteEndsAt, mine: x.votes && pid in x.votes ? x.votes[pid] : null,
      })) : [],
    rejectedGuess: e?.lastRejected || '',
  };
}

export function serialize(s) {
  const { categories, ...rest } = s;
  return JSON.stringify(rest);
}
export function deserialize(json, categories) {
  return { ...JSON.parse(json), categories };
}
