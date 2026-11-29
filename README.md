# Steel quota check

Paste the steel lines of a quote or your open orders and see, per line, whether it is likely to pay the EU's 50 % out-of-quota duty.

Live page: https://steel-quota-check.bot-pulse.workers.dev (product notes: `/notes.html`)

## Why

Since 1 July 2026 the EU caps steel imports with 283 tariff quotas by product category and country (Regulation (EU) 2026/1384, Implementing Regulation (EU) 2026/1457). Above the quota the duty is 50 % of the customs value. In Q3 2026, 17 quotas were used up on the opening day, in Q4 39. Buyers who import steel themselves need to know before they plan a delivery, not at the border.

## What it does

- Reads lines pasted from Excel or an ERP export (German or English headers, German number and date formats).
- Maps each line to its quota category, from the CN code or, as a fallback, from the item text.
- Applies the access rules of 2026/1457 (own quota, FTA pools, "Other countries", excluded countries, EEA exemption, sanctions).
- Rates the clearance date against how the same quota behaved on that day of Q3 and Q4 2026.
- Says who pays under the Incoterm, the duty in euros, which origins lasted both quarters, and drafts the supplier request for melt-and-pour evidence.

## How the item text is read

A language model (Llama 3.3 70B on Cloudflare Workers AI) extracts facts only: form, steel type, process, coating, size. Fixed rules in `public/js/classify.js` map those facts to the legal categories. Keywords that decide legal edge cases (hollow sections, plates, threaded pipe) come from the rules, not the model.

Tested on official EU binding tariff information (EBTI):

| Set | Reader | Exact | Two candidates | Wrong | No answer |
|---|---|---|---|---|---|
| 117 German rulings (used for tuning) | rules | 49 | 27 | 41 | 0 |
| 117 German rulings (used for tuning) | model + rules | 70 | 24 | 23 | 0 |
| 36 holdout rulings (23 German, 13 English) | rules | 15 | 1 | 17 | 3 |
| 36 holdout rulings | model + rules | 24 | 0 | 11 | 1 |

The first rule version passed my own 20 test lines and got 55 of the 117 rulings wrong. EBTI rulings describe products more fully than real order lines, so real texts will do worse.

## Does Q3 predict Q4?

`eval/backtest.py`: where Q3 said a quota was still open on a given day, Q4 had already run out on 9.8 % of quota-days, and only 15 of the 39 opening-day exhaustions in Q4 had also happened in Q3. The check therefore uses both quarters and never rates a quota low if it ran out earlier in Q4 than in Q3. A description is still wrong in about one case in three, so the page treats a CN code as the answer and a description as a guess.

## What is not validated

No buyer has used it yet. The quota history is a snapshot from 27 November 2026, the 2027 country split needs a new implementing act, and origin rules are simplified. See the product notes for the full list.

## Run and test

```bash
npm test                      # 36 tests, Node 20+
python3 scripts/crawl_details.py 2026-07-01 2026-10-01 2027-01-01   # refresh TARIC pages (cached in data/raw, about 1 request per second)
python3 scripts/build_quota_data.py && python3 scripts/build_legal_data.py
wrangler dev                  # page and /api/extract (needs a Cloudflare account for Workers AI)
node eval/run_rules.js llm ebti_holdout
```

## Layout

- `public/js/check.js` quota path, timing, Incoterm, paste parsing
- `public/js/classify.js` attribute extraction rules and the mapping to categories
- `src/` Worker with `/api/extract` (max 30 lines of 600 characters, output whitelisted)
- `data/legal/` annex tables typed from the Official Journal
- `eval/` EBTI cases, model outputs and results

## Author

Julius Petersen, MSc student at Nova SBE, Lisbon. Built with Claude Code for an application to Tacto. Independent work, not affiliated with or endorsed by Tacto or the European Commission. [LinkedIn](https://www.linkedin.com/in/julius-petersen-is)
