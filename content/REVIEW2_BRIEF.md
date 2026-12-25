# Content pass 2: comprehensiveness + point re-evaluation (Deep Spot)

Read /home/user/deep-spot/content/REVIEW_BRIEF.md first (rules for accuracy, aliases, rejects, output, validation) and /home/user/deep-spot/content/FORMAT.md (schema + the 50-people tier rule). This pass has two goals:

1. MORE ANSWERS. For every prompt, brainstorm what a family of ~20 people (ages 15-70, Pacific Northwest, Christian, US-born) would actually type in 30 seconds, then the long tail. Add every valid answer that's missing. Obvious missing answers are the top priority; a correct answer getting a red X is the worst outcome. Also add aliases for how people really type things.

2. RE-EVALUATE POINTS. Go through every answer's tier with the 50-people rule:
   - common (10): the first things most people say. Usually 3-8 per prompt.
   - okay (30): solid answers a decent chunk would think of.
   - rare (60): real knowledge; a few people out of 50.
   - superRare (100): deep cuts almost nobody says.
   Fix answers that are too generous (an obvious answer at rare/superRare lets people score big for no skill) and too stingy (a genuinely obscure answer stuck at common/okay). Being too generous is the more common error; check it hardest.

Accuracy still matters: verify anything you're unsure of with web search (snippets are fine); leave out what you can't confirm. Don't add or delete prompts, don't change prompt ids. You may tighten a prompt's note if it's ambiguous.

Write the WHOLE category file (all prompts, same order) to the output path you're given in /home/user/deep-spot/content/reviewed/. Do NOT edit the original files in /home/user/deep-spot/content/. Use a script (load original, modify, dump) so JSON stays valid. Validate with `cd /home/user/deep-spot && node tests/check-content.mjs <output>` (add `--local` for ferndale and ragnarok) until it prints OK.

REPORT (under 100 words per category): answers before -> after, tiers changed (how many up / down), 3 notable fixes.
