# Headline spike: judgement (15 items)

Judged on the question and headline only. "rest" was used only to see what the headline leaves out. Judge: Opus, no subagents, own knowledge.

| # | id | path | hw | alone | missing | glance |
|---|----|------|----|-------|---------|--------|
| 1 | RH01 | pipeline | 18 | PARTIAL | the immutable example (string/tuple); asked for "each" | OK |
| 2 | RH03 | pipeline | 16 | PARTIAL | the detection itself: PSI/KS tests, threshold, alert | OK |
| 3 | RH04 | pipeline | 21 | PARTIAL | why Airflow uses it (dependency ordering, scheduling, retries) | LONG (borderline) |
| 4 | RH07 | pipeline | 21 | PARTIAL | blocking client and CPU work both block the event loop | LONG (borderline) |
| 5 | EF01 | pipeline | 24 | YES | - | LONG |
| 6 | EF03 | pipeline | 20 | YES | - (how it works is extra) | OK |
| 7 | RE01 | pipeline | 33 | YES | - | LONG |
| 8 | RE02 | pipeline | 19 | YES | - | OK |
| 9 | RE02 | live | 11 | YES | - | OK |
| 10 | RE05 | live | 22 | YES | - (the CPU-parallelism cost would strengthen it) | LONG (borderline) |
| 11 | RE08 | live | 17 | PARTIAL | what a Deployment is (manages replica Pods, rollouts) | OK |
| 12 | RE10 | live | 9 | YES | - | OK |
| 13 | RE13 | live | 30 | YES | - | LONG |
| 14 | RE16 | live | 30 | YES | - | LONG |
| 15 | RE20 | live | 16 | PARTIAL | the 500 half: a server-side fault | OK |

## Summary

- alone: YES 9, PARTIAL 6, NO 0
- glance: OK 8, LONG 7 (3 of the 7 are borderline at 21-22 words)
- Both YES and OK: 4 of 15 (EF03, RE02 pipeline, RE02 live, RE10)
- By path: pipeline 4 YES / 4 PARTIAL; live 5 YES / 2 PARTIAL

**Pattern.** All 6 PARTIALs are multi-part questions: "X vs Y" (RE08, RE20), "define + why" (RH04), "example of each" (RH01), a three-part question (RH07) and a "how would you" question (RH03). On these the model answers part 1 in sentence 1 and part 2 in sentence 2, so a first-sentence cut drops half the answer. When one sentence does cover both halves (EF01, RE01, RE13, RE16), it is LONG. So with a first-sentence cut, comparison questions cannot be both complete and glanceable. No headline was preamble or a restatement of the question (NO = 0). That is the one clear win for the cut, though this sample may simply hold no preamble openers.

**Other cuts.** "First clause" would do worse: it removes the "whereas/while" half that makes EF01, RE01 and RE13 complete, turning 3 YES into PARTIAL, and fixes none of the 6 PARTIALs. A headline the model writes itself, asked to cover every part of the question in 20 words or fewer (e.g. "Image = read-only blueprint; container = running instance of it"), is the only option that could fix both failures. The cost is an extra output field and the risk that the headline and the spoken answer disagree. A cheaper rule-based alternative: for multi-part or comparison questions, bold the first two sentences. That fixes RE08, RE20, RH01 and RH04 but makes glance length worse.

**Not shown:** n = 15, from one judge with no second grader. The 20-word glance line is a rough guess, not measured reading time. All items are short technical questions; behavioural or STAR questions, where preamble openers are likely, were not sampled.
