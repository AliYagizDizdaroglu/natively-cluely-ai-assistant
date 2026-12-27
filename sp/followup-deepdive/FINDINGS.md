# Follow-up deep dive: findings (2026-10-02 18:35, Phase 1 of systematic debugging; nothing built)

Data: 228 follow-up rows over 13 graded hours (s50e–s50m, h40a–h40d): `followup-map.mjs` → `followup-map.json`,
`followup-aggregate.out.txt`, `followup-texts.out.txt`, `preview-pull-agg.out.txt`. holdout rows are read, never tuned on.

## Root cause

Context retention is time-based, not turn-based. `SessionTracker.contextWindowDuration` = 120 s evicts the parent
question; `TemporalContextBuilder` keeps at most 3 previous answers, each cut to 200 chars, within 180 s, labelled
"PREVIOUS RESPONSES (Avoid Repetition)". The rosters' follow-ups arrive ~150–190 s after the parent, so the parent
QUESTION is gone and at most a 200-char fragment of its ANSWER remains, framed as "avoid repetition".

- Parent absent ⇔ gap ≥ 120 s: 110 of 227 rows.
- In-app acceptable: parent present 101/117 (86 %; twins 90 %), parent absent 69/110 (63 %; twins 68 %).
- 19 of the 20 off-topic answers had the parent absent.

## Failure classes

1. **Evicted + referential** (the main class): S2Q06F 1/9, S1Q04F 1/9, R02F, R11F, R09F, S2Q08F 4/9, S2Q07F 5/9.
   Evicted but self-contained follow-ups survive (S1Q05F 9/9, S1Q08F, S2Q04F, R13F).
2. **Parent present, still missed** (model/difficulty): S2Q02F 4/9, S2Q01F, S2Q10F.
3. **Ear/dispatch** (rare): h40d R07F merged by the ear; h40b R07F unanswered.

## Why the 01 Oct gated replay read +3, not +4

+6 where the gate restored an evicted parent (S1Q04F, S1Q06F: www → YYY); −2 S2Q09F, a SELECTION BUG (its parent was
still in the window, so the selector skipped it and inserted the older S2Q08F question instead); −1 S2Q05F (the
correct parent block made the model re-answer the coding parent); S2Q08 −1 and S1Q08 +1 (mains, noise-sized).

## The 6c50ec3 restore's one wrong (S2Q07F, B rep 2)

- That replay ran only s50m's 10 parentless follow-ups, so a "parent actually missing" gate would have fired on
  S2Q07F too: the missing gate is not what produced it.
- The 01 Oct design's referential-cue gate does NOT fire on S2Q07F (gate-report: cue `none`), so under the gated
  design that item's bytes are today's. The wrong could not occur there.
- All six S2Q07F replay answers (both arms) drifted into ingestion. Is the 200-char answer preview pulling it?
  `preview-pull-agg.mjs` (share of the preview's own topic words reused by the answer, minus a same-run control
  preview): S2Q07F's ACCEPTABLE rows reuse the preview as much as its weak ones (lift 32 %/23 %/17 % vs 40 %/19 %/8 %).
  Not supported as S2Q07F's cause.
- Across all rows the lift rises with failure when the parent is absent (acceptable 7 %, weak 9 %, wrong 16 %, n 60/27/7)
  and is lower with the parent present (4 %, 6 %). Suggestive only: n = 7 wrong, and the top two are R09F, where
  reusing the previous answer's words is legitimate (h40d's acceptable R09F reuses 46 %). Not a finding.

## What a reliable fix needs (to design; nothing built)

- **Turn-based retention of interviewer QUESTIONS**: the last N asked questions survive regardless of seconds
  (questions only, never answers: the 6c50ec3 replay showed full answers cost S1Q04F and S2Q05F).
- **A gate that knows whether the parent is actually missing** (fixes S2Q09F's selection bug) and a selector that
  picks the most recent question, not the most term-similar older one.
- **Framing that says "context, do not re-answer"** (S2Q05F re-answered the coding parent).
- **Answer-dependent follow-ups** ("why did you choose X?") need a gist of the candidate's own answer; L38F showed
  4/12 on those without it. Separate, later, measured on its own.
- Self-contained follow-ups must stay byte-identical (S2Q07F class) — the gate's fail-safe.

## Saturday 3 Oct (registered pooled s50l re-run of the 01 Oct design)

Run it as registered: it measures the design as built, the selection bug included, and changing the code first would
void the registration. Its result decides whether the gated questions-only design ships as is or is superseded by the
turn-based design above, which gets its own spec (Fable), Opus review and pre-registered replay on non-holdout data.
