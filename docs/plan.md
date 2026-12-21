# Deep Spot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser party game: the laptop/TV page hosts, and phones join by QR code and type answers. Rarer valid answers dive you deeper.

**Architecture:** Static site, bundled with esbuild. The TV page is the authority for state, timer, answer checking and scoring. It publishes a public snapshot, and phones send intents (join/answer/appeal). The network layer sits behind one `Transport` interface with two implementations: `local` (BroadcastChannel, for dev and tests in one browser) and `firebase` (Realtime Database, for real play). Game logic is pure functions tested with `node --test`. End-to-end tests use Playwright with the local transport, 1 TV page plus N phone pages in one browser context.

**Tech Stack:** Vanilla JS ES modules, esbuild, firebase (npm, bundled), qrcode (npm), @fontsource/press-start-2p, Canvas 2D for the ocean, WebAudio-synthesized chiptune (no audio files), node:test, Playwright.

**Spec:** `/home/user/deep-spot/design.md`

## Global Constraints
- Original game: no Krillion name, tier names, or art.
- 30 s answer timer, 7 prompts per game, tiers 10/30/60/100, seafloor 700 m.
- Duplicates matched by answer id: flat −10, a prompt score never goes below 0.
- An approved appeal = 60, available only to players who ended the prompt with no valid answer.
- The first valid answer locks in.
- Up to 20 players; 20 unique colors (10 hues × solid/striped); first-come helmet+color.
- Late joiners wait; there is no all-time leaderboard; no prompt repeats within a session until the pool is exhausted.
- Host controls run only on the TV page (hidden until the mouse moves, hold-to-confirm for skip/kick, keys P/S/Y/N/Space).

## Review Focus
1. Phone refreshes mid-prompt → it rejoins as the same player, with its score and lock state intact (Task 6 e2e).
2. Two phones grab the same color at the same instant → exactly one gets it (Task 3 unit test on `claimColor`).
3. A typo that's close to two different answers (Frodo/Drogo) → red X, never a wrong lock (Task 2 test).
4. Everyone answers early, while one player is disconnected → the reveal starts without waiting for them (Task 3 test).
5. Pause during a prompt → the timer freezes, phone input locks, and it resumes with the remaining time (Task 3 test).

---

### Task 1: Scaffold + build
**Files:** `package.json`, `build.mjs`, `index.html` (TV), `play.html` (phone), `src/`, `content/`, `tests/`
- [ ] `npm i esbuild firebase qrcode @fontsource/press-start-2p` (+ dev: playwright is preinstalled globally)
- [ ] `build.mjs` bundles `src/tv/main.js` → `dist/tv.js` and `src/phone/main.js` → `dist/phone.js`, copies the html/fonts/content into `dist/`
- [ ] Scripts: `npm run build`, `npm test` (node --test tests/unit), `npm run e2e`
- [ ] Commit

### Task 2: Answer matching — `src/core/match.js`
**Produces:** `normalize(s): string`, `buildMatcher(prompt): (input) => {ok:true, answer:{id,name,tier}} | {ok:false}`
- [ ] Tests: "The Shire"→shire; "Samwise"→sam alias; "frodoo"→frodo; "drogoo" (noFuzzy)→ only an exact alias match counts; an input equally close to two answers → ok:false; within 1 edit of `reject` → ok:false; "hobbits" plural → hobbit
- [ ] Implement: normalize (lowercase, NFD strip accents, strip punctuation, collapse spaces, drop leading the/a/an, trailing s/es stripped on both sides), exact alias map, Levenshtein with allowance 0 (≤4 chars), 1 (5–8), 2 (9+)
- [ ] Commit

### Task 3: Game engine — `src/core/game.js`, `src/core/scoring.js`, `src/core/colors.js`, `src/core/prompts.js`
**Produces:** `createGame({category, prompts, now})`, a reducer `apply(state, action, now) -> state`, with actions: `join{pid,name,color,helmet}`, `answer{pid,text}`, `tick`, `pause`, `resume`, `skip`, `kick{pid}`, `appeal{pid}`, `verdict{pid,yes}`, `connected{pid,online}`, `start`, `next`, `newGame`. `publicView(state)` and `privateView(state,pid)`. `scoreRound(entries)`. `COLORS` (20). `pickPrompts(pool, used, n=7)`.
- [ ] Tests: the first valid answer locks; a red X allows retries; a timeout → 0; a dup of 60 → 50 for both; a dup of 10 → 0; an approved appeal → 60 and then counts in the dup check; appeal eligibility only for 0-scorers with a rejected guess; skip replaces the prompt (still 7 total); pause freezes the remaining time and rejects answers; "all answered" ignores offline players; kick removes the player and their answers; color claim conflict; a mid-game join → `waiting`; picking prompts with no repeats until exhausted, then a reshuffle with `repeats:true`
- [ ] Phases: `lobby → prompt → reveal → appeals → (next prompt | finale)`; appeals last 15 s or until all are resolved
- [ ] Commit

### Task 4: Transport — `src/net/local.js`, `src/net/firebase.js`, `src/net/index.js`
**Produces:** `host = await openHost(code)` with `host.publish(publicState)`, `host.sendPrivate(pid, data)`, `host.onIntent(cb(pid, intent))`, `host.onPresence(cb(pid, online))`; `player = await openPlayer(code, pid)` with `player.send(intent)`, `player.onPublic(cb)`, `player.onPrivate(cb)`. The choice is set by `?net=local` or by the presence of `src/firebase-config.js`.
- [ ] Firebase layout: `rooms/{code}/public`, `rooms/{code}/private/{pid}`, `rooms/{code}/intents/{pid}/{push}`, `rooms/{code}/presence/{pid}` (onDisconnect remove), anonymous auth
- [ ] `database.rules.json`
- [ ] Commit

### Task 5: Content — `content/{bible,general,sports,lotr}.json` + `tests/unit/content.test.js`
Format per design (id, prompt, answers[{id,name,tier,aliases,noFuzzy?}], reject[]). ~30 prompts per category, 40–300 answers each, ≥10 superRare.
- [ ] A test validates: schema, unique ids, no alias shared across answers in a prompt, tier counts, and auto-flags pairs within edit distance 2 as an error unless one of them is noFuzzy
- [ ] Generate (4 parallel content agents), then fix any test failures
- [ ] Commit

### Task 6: Phone UI — `play.html`, `src/phone/*`
Screens: join (name ≤10 chars, color grid with taken colors grayed, helmet picker) → wait → answer (prompt, timer bar, input with autocorrect off, red X shake + vibrate, "Accepted as: X", "first valid answer counts") → locked → reveal result (+pts, depth, rank) → appeal button (if eligible) → finale. Store pid+room in localStorage, auto-rejoin.
- [ ] E2E: TV + 3 phones join, answer, reveal, refresh a phone mid-prompt → same player
- [ ] Commit

### Task 7: TV UI — `index.html`, `src/tv/*`
Hatch click screen (audio unlock), lobby (QR + code, boat with bobbing divers, category picker, Start), prompt view (prompt, timer, divers that wiggle when they lock), the reveal sequencer per design (~14 s, Space skips), split ocean/board layout, zones, creature (once after a random prompt 4–6), appeals overlay (Y/N, 3 s undo), finale pan + chest + fireworks, host corner controls, chiptune music + SFX.
- [ ] E2E: a 20-bot full game reaches the finale without console errors; screenshot check at 1920×1080
- [ ] Commit

### Task 8: Deploy guide
`README.md` with Josiah's 5-minute Firebase setup and how to host it.
