# Content review brief (Deep Spot)

You are vetting answer lists for Deep Spot, a family party game (ages 15+). Players type an answer to a prompt like "Name a hobbit". Valid answers on the list score by rarity tier (common 10, okay 30, rare 60, superRare 100); anything not on the list gets a red X. The worst failure is a CORRECT answer getting a red X, so completeness matters most. The second worst is a wrong answer being accepted.

Read /home/user/deep-spot/content/FORMAT.md for the schema and tier rules.

For each prompt in your assigned slice:
1. ACCURACY: remove or fix anything factually wrong or outside the prompt's scope. Fix wrong display names and spellings.
2. COMPLETENESS (most important): add missing valid answers, especially the obvious ones players will try first (a missing common answer is a disaster), then the long tail. Aim for each prompt to cover essentially everything a reasonable person might type.
3. TIERS: re-check them against the 50-people rule in FORMAT.md. The answers most people would say first must be common; obscure deep cuts are superRare.
4. ALIASES: add realistic ways people type it: short names, last names alone (when unambiguous within the prompt), common misspellings, with/without "the", numbers as digits and as words ("toy story 2" / "toy story two"), abbreviations. All lowercase, no punctuation. Never put the same alias under two answers in one prompt; drop ambiguous ones.
5. REJECT: list common wrong answers that are spelled close to a real one, so fuzzy matching won't accept them. A reject entry must NOT exactly match any alias or answer name.
6. Keep prompt ids, prompt text and notes unless a note needs a clarification (e.g. books vs films). You may rewrite a prompt's text only if it's ambiguous. Don't add or delete prompts.

Use web search to verify facts you're unsure of (you may only see search snippets; that's fine). When unsure whether something is valid, leave it out.

OUTPUT: write ONLY your slice of prompts, as a JSON array in the same format, to the output path you were given (inside /home/user/deep-spot/content/reviewed/). Do NOT edit the original files in /home/user/deep-spot/content/ (other reviewers are reading them). Use a script (e.g. Python: load original, modify, dump) so the JSON stays valid.

VALIDATE: run `cd /home/user/deep-spot && node tests/check-content.mjs <your output file>` (add `--local` for Ferndale) and fix everything until it prints OK.

REPORT (under 120 words): answers before -> after, how many wrong entries removed/fixed, how many tiers changed, and the 3-5 most notable fixes (especially missing common answers you added).
