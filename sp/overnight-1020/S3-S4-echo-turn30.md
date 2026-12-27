# S3 + S4: the late Live echo (> 60 s) and r2's unclaimed turn:30

Systematic debugging, phases 1-3 only. No code changed, no model/API calls, no .env read. MAIN read-only.
Third-party speech and answer text are not quoted. Roster text (synthetic) is quoted where it is the evidence.

## Verdict

- **(B) turn:30 is a scoring artefact, not the echo.** turn:30 = **EF05**, a 2 s on-time follow-up. The app answered it once, at +1.5 s from the STT path. The judge exporter dropped the pair because Deepgram heard "detect it" as "detective", and the exporter's content-word overlap with the roster text is 0. 46 pairs for 47 dispatches, so the scorer found one dispatch with no pair.
- **(A) is real, but r2 does not show it.** The evidence is the 30 Sep cue re-smoke (76.5 s) and br1 (62.3 s). r2 (build 999b5152, which includes F3/F3b) has 0 doubles and 2 Live-only turns. Both are on-time rescues of roster items, not echoes. The code still lets a late echo through, for two independent reasons (A, root cause).

---

## (B) r2 "turn:30 unclaimed"

### Symptom
`grade-r2/score-b1-r2.final.out.txt` line 24 gives `VERDICT INCONCLUSIVE (bar 1 UNREADABLE; bar 2 UNREADABLE; … UNREADABLE turns: turn:30 …)`. Line 15 gives `in-hour dispatches 47 … unclaimed turns 1`. Line 13 gives `in-app pairs 46`.

### Evidence (run `MAIN/electron/test/golden/interview60.runs/2026-10-13T03-23-31-b1-final-r2/`)
| what | where | value |
|---|---|---|
| roster item | `interview60.timeline.json` lines 278-286 | EF05, followup, chain RE11, q "How would you detect it?", clipSecs 2.0045, playedAt 1791861307613 (03:15:07.613Z) |
| parent | same file, lines 268-275 | RE11 "What is overfitting?", played 03:14:45.703Z, answered turn 29 (Live-shown, `verbal-diag.log` 33101) |
| STT mark + answer | `natively_debug.log` 3006 (mark, 03:15:10.070Z) and 3008 (answer, 03:15:10.341Z) | `source=whisper verdict=match`, anchor = the misheard 4-word question ("detect it" → "detective") |
| router | `verbal-diag.log` 33102 / 33114 | `dispatch turn=30 … q_src=vad`; `route=hard live_words=1 shown=pipeline shadow=3327 superseded=no` |
| play window | spoke end 03:15:09.618Z; q_at 03:15:09.135Z; dispatch +0.72 s after the clip ended | inside EF05's window, and no other item plays nearby (RH12 plays at about 03:15:37) |
| the answer | `verbal-diag.log` 33110-33113 | one answer, on topic (not quoted), first token 3321 ms |
| export | `interview60.judge.pairs.json` | 46 items; no EF05 (the only roster id missing); pairs on either side are RE11 03:14:50.900Z and RH12 03:15:39.232Z |

Trigger: a plain STT-path answer. It is not Live (Live gave 1 word, the HARD marker), not the detector re-firing, not small talk, and not an echo. Nothing in the 60 s before it repeats EF05.

### Mechanism (code)
1. `MAIN/electron/test/golden/interview60.judge.mjs:115` scores `overlap(d.anchor, it.q)`. `contentWords` (line 71) keeps words longer than 3 letters that are not stop words. Anchor {detective} against item {detect}: 0 shared words. "would" is a stop word, and "how", "you" and "it" are too short.
2. Line 123: `best && bestOv >= 0.25 ? best : contentWords(d.anchor).length === 0 ? byTime : null`. The anchor has a content word, so the time-only fallback is refused and the item is `null` → `id: '?'`.
3. Line 327: `pairAnswers(...).filter((p) => p.id !== '?')` drops the pair from the export, silently.
4. `natively-lab/sp/bundle-1/flight/grade/score-b1.mjs` lines 294-298: the dispatch maps to EF05 by play window (unmappable 0), but `turnPair` has no entry for turn 30, and EF05 has no sibling pair, so it is not a double. Result: `unreadable.add('turn:30')` → bars 1 and 2 UNREADABLE (lines 343, 351).

### Candidate causes
| # | cause | verdict |
|---|---|---|
| B1 | Exporter: a strict word match (no stem or prefix) plus a silent drop of `'?'` pairs | **root cause** (an artefact of the harness) |
| B2 | A late Live echo or a stray turn | refuted: q_src=vad, STT source, on time, no earlier claim of this text |
| B3 | Small talk or a detector re-emission opened a turn | refuted: one mark (3006), one answer (3008), mapped to EF05 by the scorer's own reader |
| B4 | Scorer bug in `joinInapp` | refuted: the join is correct; the pair is simply absent from its input |
| amplifier | STT mishearing of a 2 s clip ("detect it" → "detective") | external; it will recur on short follow-ups |

### Minimal fix (harness only, no app change)
- `interview60.judge.mjs` `overlap`: count two content words as equal when one is a prefix of the other and the shorter one has at least 5 letters (detect/detective, model/models). Optionally, also log every `'?'` drop at export (`JUDGE dropped unclaimed dispatch <iso> anchor-words=<n>`) instead of filtering silently (rule 11).
- Tests first (`interview60.judge.test.*`, watch each fail):
  1. A dispatch inside EF05's window with anchor "How would you detective?" → `id === 'EF05'` (today `'?'`).
  2. Negative: an anchor with unrelated content words inside the same window stays `'?'`. This is the fabrication guard from the after8 M11 comment at lines 107-114.
  3. Negative: a 4-letter prefix ("data" vs "database") does not match.
- Re-export r2 and re-score: the expected result is 47 pairs and 0 unclaimed. EF05 then needs grading by the two pinned graders (Opus, `--setting-sources project,local`). Whether r2 may be re-scored under the sealed registration plus the r2 amendment is the user's ruling: the scorer's rules are not changed by this fix, only its input.
- Risks: prefix matching can let an answer to nobody claim an item that shares a long stem. The 0.25 floor plus the window bound limit this. Replay the export over all run dirs and diff the claimed ids before adopting it.

---

## (A) Late Live echo past 60 s

### Symptom
The Live ear re-announces a question that was already answered more than 60 s earlier. It opens a new Live-only turn and the question is answered again (a double), or the stale text contaminates the next turn.

### Evidence (ids and timestamps only; from `natively-lab/sp/dispatcher/DIAGNOSIS.md`)
| run | item | event |
|---|---|---|
| cue re-smoke v2, `2026-09-30T13-46-52-cuesmoke` (whole-turn) | S1Q08 | admitted 13:37:15.989, answered 13:37:15.987 from 5 finals; Live caption 13:38:28.158 (Live had been silent 20 min, 20+ reconnects); `mark source=live verdict=unverifiable` 13:38:28.725 → new turn → `gate=77675 finals=0 live=1` → second answer 13:38:32.441. Age 76.45 s > 60 s; Jaccard 0.82 would have matched (DIAGNOSIS §3.2, lines 86-106) |
| br1, `2026-09-30T11-45-30-br1` (MAIN 0ef42a0) | S1Q08 | replayed without the false "no": first answer 11:01:47.374, echo answer 11:02:49.718 = +62.3 s, a double (§4.3, lines 207-211) |
| br1 | S1Q10F → S2Q01 | echo +52 s opened a Live-only turn at 11:11:16 (dropped by the deduper, inside 60 s); S2Q01's finals then joined that stale turn (R21 route, 11:11:38.629) |
| s50i | S2Q07 → S2Q07F | a 156 s-late S2Q07 claim marked S2Q07F's open turn |
| 18 hours | | Live claim lag p50 3.0 s, p90 4.1 s; verified tails 62 s and 74 s; 45 Live-only turns: 25 dropped as answered duplicates, 2 doubles (S1Q08 76.5 s; h40c R18 31.9 s, where "PR AUC" against "PRAUC" defeats the text rules) (§4.4, lines 216-235) |
| r2 (post-F3b) | none | 0 doubles; Live-only turns at `natively_debug.log` 2797 (RH19, turn 27, +4 s) and 3685 (turn 38, +4 s): both on-time rescues. Many `reason=stale-mark` drops (first at line 301), all inside the window. No recurrence in this hour, so r2 neither confirms nor refutes the fix |

### Code path (MAIN)
1. `electron/main.ts:2151` drops a Live claim under 4 words (`isFragment`) unless `followUp`. A long echo passes.
2. `main.ts:2166-2179` (auto mode): D2 `isLateFinalChip` applies to whisper only. Then **F3/F3b**: `chipDeduper.isAnsweredDuplicate(...)`. If true → `drop … reason=stale-mark`.
3. `electron/services/ChipDeduper.ts:192-203` `isAnsweredDuplicate`:
   - line 198: only the **latest** answered entry is a candidate (`sort by answeredSeq [0]`);
   - line 199: only if `now - latest.at < answeredWindowMs` (60_000, line 145). `at` is the **admit** time (line 176), not the answer time;
   - line 253: past `windowMs` (20 s), texts with fewer than 4 content words never match.
4. `ChipDeduper.ts:162`: `admit()` also prunes answered entries older than 60 s, and `cacheSize` 10 (line 147, shift at 178) evicts older ones regardless.
5. If not stale: `main.ts:2180` `turn.liveClaim(...)` → with no open turn, a Live-only turn opens (`interviewerTurn.ts`; turns are forgotten 8 s after close, DIAGNOSIS C5/C6), which dispatches after the unfinished hold → second answer. If a turn is open, the stale Live text joins it (contamination).

### Candidate causes
| # | cause | for | against | verdict |
|---|---|---|---|---|
| A1 | **Time-bounded identity**: the only echo guard is a 60 s wall clock counted from the admit time; nothing remembers an answered turn longer than that (`ChipDeduper.ts:145,162,199`; the turn machine forgets after 8 s) | cue smoke 76.45 s; br1 62.3 s; text match 0.82 | none | **root cause, part 1** |
| A2 | **Latest-only rule (F3b, line 198)**: even inside 60 s, an echo of an answered question that is not the most recent one is not stale. At a typical item spacing of 20-25 s, any echo older than about 25 s has a newer answer in between, so the guard misses it | by construction; br1 S1Q10F's echo +52 s fell after S2Q01 began | the 25 drops in §4.4 came from `admit()`'s duplicate path, not F3b; no flight case yet fails on this rule alone | **root cause, part 2** (latent, introduced by F3b 2026-10-12) |
| A3 | Live lag (reconnect storms, 73 s output gap) | both verified tails sit in reconnect-heavy hours | external | amplifier, not fixable in the dispatcher |
| A4 | Text rules defeated by paraphrase or tokenisation ("PR AUC" against "PRAUC") | h40c R18 31.9 s | a separate defect, inside the window | separate (normalisation), out of scope |
| A5 | `isFragment` should catch echoes | no: echoes are full questions | | refuted |

### Minimal fix design (no code yet)
Matches the agenda's "echo memory" (AGENDA lines 383, 436, 441), scoped down to the deduper and the F3b call site:
- Add an **answered ring** in `ChipDeduper`: the last 3 answered entries (text, anchor, answeredAt). It is not pruned by `answeredWindowMs` or `cacheSize`.
- In `isAnsweredDuplicate`, for `source === 'live'` only: if the claim matches any ring entry with **no age limit**, it is stale. Matching uses the existing rules for 4 or more content words on both sides (containment / Jaccard ≥ 0.7, or the reconciler overlap ≥ 0.5 as registered), choosing the best match, and only if strictly better than its overlap with the **open** turn's own text (the I1 guard, AGENDA 471, s50g S2Q01F).
- Keep the latest-only rule unchanged for short texts and for whisper, so "Why that one?" still marks.
- Log `verdict=late-echo age=<ms>` instead of `stale-mark`, so flights can count echoes.
- br1 note (DIAGNOSIS §8): this part alone is safe. S1Q08 in br1 was never answered from STT, so its echo is not absorbed and br1 keeps one (late) answer. The unsafe direction is shipping "revive" (part 1, option 1) **without** this.

### Failing tests to write first
`ChipDeduper.test.ts`:
1. Answer Q1 (≥ 4 content words) at t0; at t0+76_450 a Live re-emission (Jaccard 0.82 variant) → `isAnsweredDuplicate === true` (today false: pruned).
2. Answer Q1 at t0 and Q2 at t0+25 s; Live re-emits Q1 at t0+52 s → true (today false: latest-only).
3. Negative: the same as 2 with source whisper → unchanged (false).
4. Negative: a short follow-up repeat ("Why that one?") after a newer answer → false (it still marks).
5. Negative: after8 W08 pair (shared frame "difference between", different nouns) at +49 s → false.
6. Negative (I1): an open follow-up whose own Live claim overlaps its open turn at least as well as its parent → not absorbed.

Replay (`interviewerTurn.replay.test.ts` with verdict feeding, DIAGNOSIS §8): `2026-09-30T13-46-52-cuesmoke-turns.json` (offset 776 ms) → S1Q08 dispatched once (today 2); `…br1-turns.json` (1419 ms) → S1Q08 once; s50a/after9 unchanged. Then run the all-logs dispatch replay (32 run logs, as D1 did) and review every row that changed.

### Risks
- **A real re-ask** (the interviewer repeats an answered question 2+ minutes later) is silently dropped. That is acceptable in an interview (the answer is already on screen), but it is unmeasured: no roster has a deliberate repeat.
- **Paraphrased echoes** escape the text rules (R18 class), so the fix reduces doubles but does not remove them.
- **A follow-up that shares its parent's long noun phrase** may be absorbed. The open-turn comparison and the 4-content-word floor guard this, but they are proven only on s50g S2Q01F and after8 W08.
- **r2 cannot show the fix working** (no echo occurred in it). Verification needs the replay fixtures above, plus a live hour with Live reconnects.

## Not shown
- `interviewerTurn.ts` was not re-read this pass (the budget). The "forgotten after 8 s" claim rests on DIAGNOSIS C5/C6 (1 Oct, pre-F3b); confirm the line numbers before writing the spec.
- The r2 Live marks that joined an open turn (contamination without a double) were not enumerated.
- EF05's answer is ungraded. Bars 1-2 stay UNREADABLE until it is re-exported and graded, if the user allows that.
- Scratch probe: `…\scratchpad\t30.mjs` (lists roster ids missing from the export).
