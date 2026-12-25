import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, apply, publicView, privateView, tallyVotes, ROUNDS, PROMPT_MS, GET_READY_MS, VOTE_MS } from '../../src/core/game.js';
import { scoreRound } from '../../src/core/scoring.js';
import { pickPrompts } from '../../src/core/prompts.js';
import { COLORS } from '../../src/core/colors.js';

function mkPrompt(i) {
  return {
    id: 'p' + i, prompt: 'Prompt ' + i,
    answers: [
      { id: 'a', name: 'Alpha', tier: 'common', aliases: ['alpha'] },
      { id: 'b', name: 'Bravo', tier: 'okay', aliases: ['bravo'] },
      { id: 'c', name: 'Charlie', tier: 'rare', aliases: ['charlie'] },
      { id: 'd', name: 'Delta', tier: 'superRare', aliases: ['delta'] },
    ],
  };
}
const pool = Array.from({ length: 30 }, (_, i) => mkPrompt(i));
const categories = { test: pool };

let T = 1_000_000;
function setup(n = 3) {
  T = 1_000_000;
  let s = createGame({ code: 'ABCD', categories });
  for (let i = 0; i < n; i++) {
    s = apply(s, { type: 'join', pid: 'p' + i, name: 'P' + i, color: COLORS[i].id, helmet: 'brass' }, T);
  }
  s = apply(s, { type: 'start', category: 'test' }, T);
  T += GET_READY_MS;
  return s;
}
const act = (s, a, dt = 0) => { T += dt; return apply(s, a, T); };

test('scoreRound: dup penalty flat -10, floored at 0', () => {
  const r = scoreRound({
    x: { id: 'c', tier: 'rare' }, y: { id: 'c', tier: 'rare' }, z: { id: 'c', tier: 'rare' },
    u: { id: 'a', tier: 'common' }, v: { id: 'a', tier: 'common' }, w: { id: 'd', tier: 'superRare' },
  });
  assert.equal(r.x.total, 50); assert.equal(r.z.dup, 10);
  assert.equal(r.u.total, 0); assert.equal(r.w.total, 100);
});

test('join, start, 7 prompts picked, colors unique', () => {
  let s = createGame({ code: 'ABCD', categories });
  s = apply(s, { type: 'join', pid: 'a', name: 'Ann', color: COLORS[0].id, helmet: 'crown' }, 1);
  s = apply(s, { type: 'join', pid: 'b', name: 'Bob', color: COLORS[0].id, helmet: 'crown' }, 2);
  assert.equal(privateView(s, 'b').error, 'color_taken');
  assert.equal(privateView(s, 'b').joined, false);
  s = apply(s, { type: 'start', category: 'test' }, 3);
  assert.equal(s.phase, 'prompt');
  assert.equal(s.prompts.length, ROUNDS);
});

test('first valid answer locks, red X allows retries', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'zzz' });
  let pv = privateView(s, 'p0');
  assert.equal(pv.entry.locked, false);
  assert.equal(pv.entry.feedback.ok, false);
  s = act(s, { type: 'answer', pid: 'p0', text: 'charlie' });
  s = act(s, { type: 'answer', pid: 'p0', text: 'delta' });
  pv = privateView(s, 'p0');
  assert.equal(pv.entry.locked, true);
  assert.equal(pv.entry.lockedName, 'Charlie');
});

test('answers before get-ready ends are ignored', () => {
  let s = createGame({ code: 'X', categories });
  s = apply(s, { type: 'join', pid: 'p0', name: 'A', color: COLORS[0].id, helmet: 'brass' }, 0);
  s = apply(s, { type: 'start', category: 'test' }, 0);
  s = apply(s, { type: 'answer', pid: 'p0', text: 'alpha' }, 10);
  assert.equal(privateView(s, 'p0').entry.locked, false);
});

test('timeout -> reveal, no answer scores 0, depth updated', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'delta' });
  s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
  assert.equal(s.phase, 'reveal');
  const pub = publicView(s, T);
  assert.equal(pub.results.p0.total, 100);
  assert.equal(pub.results.p1.total, 0);
  assert.equal(pub.players.find((p) => p.pid === 'p0').depth, 100);
});

test('everyone answered (offline ignored) -> reveal early', () => {
  let s = setup();
  s = act(s, { type: 'connected', pid: 'p2', online: false });
  s = act(s, { type: 'answer', pid: 'p0', text: 'alpha' });
  s = act(s, { type: 'answer', pid: 'p1', text: 'bravo' });
  assert.equal(s.phase, 'reveal');
});

test('pause freezes timer and blocks answers', () => {
  let s = setup();
  s = act(s, { type: 'pause' }, 5000);
  s = act(s, { type: 'answer', pid: 'p0', text: 'alpha' });
  assert.equal(privateView(s, 'p0').entry.locked, false);
  s = act(s, { type: 'tick' }, 60_000);
  assert.equal(s.phase, 'prompt');
  s = act(s, { type: 'resume' });
  assert.equal(publicView(s, T).endsAt - T, PROMPT_MS - 5000);
});

test('skip replaces the prompt, still 7 rounds', () => {
  let s = setup();
  const before = s.prompts[0].id;
  s = act(s, { type: 'answer', pid: 'p0', text: 'alpha' });
  s = act(s, { type: 'skip' });
  assert.notEqual(s.prompts[0].id, before);
  assert.equal(s.prompts.length, ROUNDS);
  assert.equal(privateView(s, 'p0').entry.locked, false);
});

test('appeals: only zero-scorers with a rejected guess; host picks points; dup among appeals', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'golf' });
  s = act(s, { type: 'answer', pid: 'p1', text: 'golf' });
  s = act(s, { type: 'answer', pid: 'p2', text: 'alpha' });
  s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
  s = act(s, { type: 'endReveal' });
  assert.equal(s.phase, 'appeals');
  assert.equal(privateView(s, 'p2').canAppeal, false);
  assert.equal(privateView(s, 'p0').canAppeal, true);
  s = act(s, { type: 'appeal', pid: 'p0' });
  s = act(s, { type: 'appeal', pid: 'p1' });
  s = act(s, { type: 'appeal', pid: 'p2' });
  assert.equal(publicView(s, T).appeals.length, 2);
  // p0's appeal: voters are p1 and p2. Bad points and self-votes are ignored.
  s = act(s, { type: 'vote', pid: 'p1', target: 'p0', points: 7 });
  s = act(s, { type: 'vote', pid: 'p0', target: 'p0', points: 100 });
  assert.equal(Object.keys(s.appeals.p0.votes).length, 0);
  assert.equal(privateView(s, 'p1').votes.length, 1, 'p1 can vote on p0 (not on own appeal)');
  s = act(s, { type: 'vote', pid: 'p1', target: 'p0', points: 30 });
  assert.equal(s.appeals.p0.status, 'pending');
  s = act(s, { type: 'vote', pid: 'p2', target: 'p0', points: 30 });
  assert.equal(s.appeals.p0.status, 'yes', 'closes once everyone has voted');
  assert.equal(publicView(s, T).results.p0.total, 30);
  assert.equal(privateView(s, 'p0').appeal.points, 30);
  // p1's appeal: 1 yes (100) vs 1 no -> tie -> denied
  s = act(s, { type: 'vote', pid: 'p0', target: 'p1', points: 100 });
  s = act(s, { type: 'vote', pid: 'p2', target: 'p1', points: 0 });
  assert.equal(s.appeals.p1.status, 'no');
  assert.deepEqual(s.appeals.p1.tally, { yes: 1, no: 1 });
  assert.equal(publicView(s, T).results.p1.total, 0);
});

test('tallyVotes: majority decides, most-picked points win, ties go lower', () => {
  assert.deepEqual(tallyVotes({}), { yes: 0, no: 0, passed: false, points: 0 });
  assert.equal(tallyVotes({ a: 30, b: 0 }).passed, false);
  assert.deepEqual(tallyVotes({ a: 30, b: 30, c: 100, d: 0 }), { yes: 3, no: 1, passed: true, points: 30 });
  assert.equal(tallyVotes({ a: 100, b: 10 }).points, 10);
  assert.equal(tallyVotes({ a: 100, b: 100, c: 10 }).points, 100);
});

test('appeal votes close at the deadline with whatever was cast; host skip closes early', () => {
  let s = setup(4);
  s = act(s, { type: 'answer', pid: 'p0', text: 'nope' });
  s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
  s = act(s, { type: 'endReveal' });
  s = act(s, { type: 'appeal', pid: 'p0' });
  s = act(s, { type: 'vote', pid: 'p1', target: 'p0', points: 60 });
  s = act(s, { type: 'tick' }, 1000);
  assert.equal(s.appeals.p0.status, 'pending');
  s = act(s, { type: 'tick' }, VOTE_MS);
  assert.equal(s.appeals.p0.status, 'yes', '1 yes, 0 no at the deadline');
  assert.equal(s.results.p0.total, 60);
  let s2 = setup(4);
  s2 = act(s2, { type: 'answer', pid: 'p0', text: 'nope' });
  s2 = act(s2, { type: 'tick' }, PROMPT_MS + 1500);
  s2 = act(s2, { type: 'endReveal' });
  s2 = act(s2, { type: 'appeal', pid: 'p0' });
  s2 = act(s2, { type: 'next' });
  assert.equal(s2.appeals.p0.status, 'no', 'no votes -> denied');
});

test('appeals phase advances after window when nothing pending', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'nope' });
  s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
  s = act(s, { type: 'endReveal' });
  s = act(s, { type: 'tick' }, 16_000);
  assert.equal(s.phase, 'prompt');
  assert.equal(s.round, 1);
});

test('no eligible appeals -> straight to next prompt; finale after 7', () => {
  let s = setup();
  for (let r = 0; r < ROUNDS; r++) {
    s = act(s, { type: 'answer', pid: 'p0', text: 'delta' });
    s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
    assert.equal(s.phase, 'reveal');
    s = act(s, { type: 'endReveal' });
    T += GET_READY_MS;
  }
  assert.equal(s.phase, 'finale');
  assert.equal(publicView(s, T).players.find((p) => p.pid === 'p0').depth, 700);
});

test('kick removes player and their answer from dup check', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'charlie' });
  s = act(s, { type: 'answer', pid: 'p1', text: 'charlie' });
  s = act(s, { type: 'kick', pid: 'p1' });
  s = act(s, { type: 'tick' }, PROMPT_MS + 1500);
  const pub = publicView(s, T);
  assert.equal(pub.results.p0.total, 60);
  assert.equal(pub.players.some((p) => p.pid === 'p1'), false);
});

test('mid-game join waits; rejoin keeps state; newGame resets depth', () => {
  let s = setup();
  s = act(s, { type: 'answer', pid: 'p0', text: 'delta' });
  s = act(s, { type: 'join', pid: 'late', name: 'Late', color: COLORS[9].id, helmet: 'crown' });
  assert.equal(privateView(s, 'late').waiting, true);
  s = act(s, { type: 'join', pid: 'p0', name: 'P0', color: COLORS[0].id, helmet: 'brass' });
  assert.equal(privateView(s, 'p0').entry.locked, true);
  s = act(s, { type: 'newGame' });
  assert.equal(s.phase, 'lobby');
  assert.equal(privateView(s, 'late').waiting, false);
  assert.ok(publicView(s, T).players.every((p) => p.depth === 0));
});

test('20 player cap', () => {
  let s = createGame({ code: 'X', categories });
  for (let i = 0; i < 21; i++) s = apply(s, { type: 'join', pid: 'q' + i, name: 'Q' + i, color: COLORS[i % 20].id, helmet: 'brass' }, i);
  assert.equal(publicView(s, 99).players.length, 20);
  assert.equal(privateView(s, 'q20').error, 'full');
});

test('pickPrompts: no repeats until exhausted, then reshuffles', () => {
  const used = new Set();
  const seen = new Set();
  for (let g = 0; g < 4; g++) {
    const { prompts, repeats } = pickPrompts(pool, used, 7);
    assert.equal(repeats, false);
    prompts.forEach((p) => { assert.ok(!seen.has(p.id)); seen.add(p.id); });
  }
  const { prompts, repeats } = pickPrompts(pool, used, 7);
  assert.equal(prompts.length, 7);
  assert.equal(repeats, true);
});

test('pickPrompts: never-played first, then the ones played longest ago', () => {
  const history = {};
  // nights 1-4 play 28 of the 30 prompts
  for (let g = 0; g < 4; g++) pickPrompts(pool, new Set(), 7, new Set(), history, 1000 + g);
  const unplayed = pool.filter((p) => !(p.id in history)).map((p) => p.id);
  assert.equal(unplayed.length, 2);
  // a new night (fresh room) gets the 2 unplayed ones plus 5 from night 1
  const { prompts } = pickPrompts(pool, new Set(), 7, new Set(), history, 2000);
  const ids = prompts.map((p) => p.id);
  for (const id of unplayed) assert.ok(ids.includes(id));
  // the other 5 were last played on night 1 (t=1000) before being re-picked
  assert.equal(Object.values(history).filter((t) => t === 1000).length, 2);
});
