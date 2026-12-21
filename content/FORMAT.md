# Deep Spot content format

One JSON file per category: an array of prompt objects.

```json
[
  {
    "id": "lotr-hobbits",
    "prompt": "Name a hobbit",
    "note": "Books or films",
    "answers": [
      {"id":"frodo","name":"Frodo Baggins","tier":"common","aliases":["frodo","frodo baggins","mr frodo"]},
      {"id":"sam","name":"Samwise Gamgee","tier":"common","aliases":["sam","samwise","sam gamgee","samwise gamgee"]},
      {"id":"lobelia","name":"Lobelia Sackville-Baggins","tier":"rare","aliases":["lobelia","lobelia sackville baggins"]},
      {"id":"drogo","name":"Drogo Baggins","tier":"superRare","aliases":["drogo","drogo baggins"]}
    ],
    "reject": []
  }
]
```

Rules:
- tier is one of: "common" (10), "okay" (30), "rare" (60), "superRare" (100).
- Tiering: imagine 50 different people aged 15 to 70 (teens, grandparents, superfans, casual) each naming their first 5 answers. An answer that >=20% would say is common, 5-20% okay, 1-5% rare, and valid answers almost nobody would think of are superRare.
- Target per prompt: 40-300 valid answers, a long tail, at least 12 superRare, roughly 5-15 common.
- aliases: every reasonable way a person might type it, all lowercase, no punctuation (spaces ok). Include the full name, the short name, nicknames, alternate spellings, and Bible translation variants (e.g. elijah/elias). The id need not be in aliases, but the main short name must be.
- No alias may appear under two different answers in the same prompt.
- "reject": common WRONG answers that are close in spelling to a real one, or that people often say wrongly (lowercase).
- Answers must be factually correct. When unsure, leave it out.
- Prompt ids are unique, prefixed with the category ("bible-", "gk-", "sports-", "lotr-").
- 30 prompts per file. The "note" field is optional and clarifies scope (e.g. "Books or films", "Any era").
- Good prompts have 40-300 valid answers with a long tail. Avoid: tiny closed sets (e.g. members of the Fellowship), answers that are descriptions ("name a miracle"), and opinions ("favorite X").
- Audience: family, ages 15+, Christian-friendly. Keep content clean.
