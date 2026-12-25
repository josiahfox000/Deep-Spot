# Deep Spot — Design (draft for review, 2026-12-21)

## What it is
An original family party game, played the Jackbox/Quiplash way: one laptop's screen is cast to the TV, and everyone plays on their own phone. It takes the core idea of the daily web game Krillion ("the rarer your valid answer, the more points") and turns it into multiplayer. It must NOT copy Krillion's name, tiers, look or content.

## Who / why
Josiah's extended family (up to ~20 players, ages 15+), playing together at family gatherings. Josiah hosts and doesn't play. Success = loud, fun rounds; the reveal moment feels huge.

## Core loop
- Host (Josiah) picks ONE category before the game: Bible, General Knowledge, Sports, Lord of the Rings. No "mix" option.
- A game = 7 prompts from that category (e.g. "Name a type of wine").
- Each prompt: 30-second timer. Players type answers on their phones.
  - Answers are checked against a pre-built list for that prompt (hundreds of answers each, forgiving of typos/spelling).
  - Invalid answer -> big red X on the phone; player can keep guessing until time runs out.
  - Valid answer locks in their score for that prompt.
  - No valid answer by the buzzer = 0.
- Scoring tiers (per accepted answer): Common 10, Okay 30, Rare 60, Super Rare 100. Max 700 per game.
- Duplicate answers: if 2+ players give the same answer, each loses 10.
- No "trap answer" tier. No "you could've said..." reveal of answers nobody gave.
- Points = meters of depth. Seafloor is at 700 m (only a perfect game touches bottom).

## Appeals (host overrule)
After the reveal, anyone who got red X'd can tap "Appeal" on their phone. It pops up on the TV, and Josiah clicks Yes or No right there, in front of everyone. Approved = 60 points (Rare). No limit on how many appeals a player can make. Josiah wants everything run from his laptop. No separate private host tab or host phone (he turned both down).

## Host controls
Small corner buttons on the TV/laptop screen: pause, skip prompt, kick player.

## Joining
- The TV shows a QR code plus a short room code as backup.
- Players pick a name, a color (first come, first served; a color someone has taken is unavailable; ~20 distinct colors), and a helmet (brass classic, shark fin, crown, etc.). Customization is minimal.
- Late arrivals wait for the next game (no joining mid-game).
- Lobby: divers bob on a boat at the surface.

## TV screen
- Style: 8-bit cartoony, chiptune music and SFX (bloops when someone answers).
- During a prompt, player icons sit on screen, and each does a little animation when that player locks in an answer (no answer shown yet).
- REVEAL (the money moment, make it dopamine): starts when the timer ends or everyone has answered. Drumroll + screen shake, then everyone's answers and "+points" burst up together, each diver plunges deeper with bubble trails, and any 100 gets a gold flash + fanfare. Each person's actual answer is shown.
- Ocean zones change with depth: bright blue at the top, then darker water with glowing 8-bit fish, getting creepier and weirder, with scarier monsters near the bottom. A giant creature, never fully seen, only its outline, swims by once at a random point in the mid-to-late game.
- Finale: the camera pans down past every diver from shallowest to deepest. A treasure chest drops to the winner, who lands on it, and it bursts open with 8-bit fireworks. A tie shares the chest.

## Phone screen
Join form, answer input with red X / accepted feedback, own running score/depth, appeal button.

## Content
4 categories x ~30 prompts each, each prompt with a large tiered answer list. Difficulty pitched at teen-to-adult. No prompt repeats across games in the same night. Each game starts fresh (no all-time leaderboard).

## Open: how it gets built (Josiah is non-technical; builder's call)
Needs realtime sync between ~20 phones and the laptop. Hosting/tech TBD.

---
# Review round (5 reviewers): calls folded in

## Tech (builder's call)
- Static site on GitHub Pages + Firebase Realtime Database (free tier, 100 connections). Laptop TV page is the authority: it runs the timer, checks answers (so phones can't see the lists), scores, and handles appeals. Phones are thin clients with anonymous sign-in.
- Phone refresh/disconnect: auto-rejoin with the same name/color/helmet/score; a missed prompt = 0. Laptop reload resumes from saved state.
- Buzzer: the laptop clock decides, with ~1 s grace for lag.
- Color claims use atomic transactions (first come, first served).
- REQUIRES JOSIAH: create a free Firebase project with a Google account (~5 min, guided) and paste the public config.
- Rejected: claude.ai artifact rooms (family phones can't access them), PeerJS/WebRTC (unreliable on cell data), local Node server (same-Wi-Fi/firewall pain), Supabase/PartyKit/Render (unreachable from here or cold starts).

## Rules clarified
- The FIRST valid answer locks in (no upgrading). The phone says so before round 1 and shows "Accepted as: Merlot".
- Order: lock answers -> reveal -> appeals -> duplicate check (including approved appeals).
- Duplicates are matched by answer ID (Strider = Aragorn), a flat -10 no matter how many matched, and a prompt score never goes below 0. Shown as "+60 -10 DUPE".
- Skip = the prompt is thrown out and replaced (always 7 prompts, so 700 m stays perfect).
- Pause freezes the timer and locks phone input.
- Disconnected players keep their score; "everyone answered" counts only connected players. Kicked players are removed entirely.
- Phone autocorrect/autocapitalize off; the typed text is kept after a red X for quick edits.

## TV
- Split screen: ocean on the left 60% (all 0-700 m visible, fixed lanes), board on the right 40% (name, answer, +points, total, sorted by depth). The finale uses a tall cinematic scroll.
- Reveal ~14 s: drumroll/shake -> answer cards slam in -> points revealed tier by tier, cheapest first (gold flash + fanfare for 100, red DUPE stamp, sad trombone for 0) -> all divers plunge with bubble trails -> board re-sorts -> "NEW LEADER"/"BIGGEST DIVE" banner. Space skips ahead; later prompts run the sweep faster.
- Audio: a full-screen "CLICK TO OPEN THE HATCH" on load unlocks sound. Cast the tab (or HDMI) so audio reaches the TV.
- Host controls hidden until the mouse moves; skip/kick need a hold to confirm. Keys: P pause, S skip, Y/N appeals; 3 s undo on verdicts.
- 20 colors = 10 color-blind-safe hues x solid/striped wetsuit, plus helmet + lane number as second cues.
- Zones: Sunlit 0-60, Reef 60-160, Twilight 160-300, Midnight 300-450, Abyss 450-600, Bottom 600-700. Giant shadow: once, after a random prompt 4-6, lights dim, rumble, silhouette crosses 250-450 m in 5 s.

## Content
- One JSON file per category; each answer has an id, display name, tier, aliases, and an optional noFuzzy flag; a per-prompt reject list for near-misses.
- Matching: normalize -> exact alias match -> length-scaled typo tolerance (never across look-alike answers like Frodo/Drogo) -> ambiguous = red X.
- Tiers come from a "simulated survey" (~50 AI personas listing what comes to mind): >=20% Common, 5-20% Okay, 1-5% Rare, never named = Super Rare.
- QA: an adversarial "what's missing" pass, automated collision checks, a Josiah skim, a dry run, and a log of every red X/appeal to patch the lists after each party.
- Prompt sweet spot: 40-300 valid answers with a long tail. Avoid tiny closed sets, descriptive answers, and "favorite X".

## Smallest playable version (if time runs short)
Core loop + scoring + a basic reveal + a names-only lobby + depth bars + 1-2 categories. Cut order: giant creature, finale pan, helmets, zone art, categories 3-4, appeals UI, music.

## Decided after review
- Appeals: the other players vote on their phones: NO, or YES with 10/30/60/100. More YES than NO passes (ties and no votes fail); the points are the amount YES voters picked most (ties go lower). 20 s to vote; closes early once everyone has voted. (Josiah moved this off the host.) Only players who ended the prompt with no valid answer can appeal (their last rejected guess). (Josiah set the 60; the eligibility rule is the builder's call.)
- Prompt pool runs out (~4 games of one category in a night): reshuffle the used prompts and show the host a small "repeats from here" note. (Builder's call.)
