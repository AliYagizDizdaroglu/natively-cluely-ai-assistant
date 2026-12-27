# Brief: Gemini 3.8 Live thinking-modes re-check (fix-1130 track G)

User (2026-11-30): "check the 3.8 live thinking modes again to see whether they got better to fit our app".

## Prior state (do not re-derive)
On 2026-10-02 22:33 the re-probe `natively-lab/sp/et-live/` ran ONE rep of 6 pairs / 8 graded items (S2Q02(F), S2Q06F, S2Q07F, S1Q02(F), S1Q04F, S2Q10F) for `gemini-3.8-live-extended-thinking` at thinkingLevel low and medium, graded blind beside plain `gemini-3.8-live` (bare) and the app (`et-live/analyze.out.txt`):
- ETLOW answered 6/8 (2 "system error" apologies), first word p50 2.2 s, last word 21.8 s, acceptable 3.0/8, 0 wrong
- ETMED answered 2/8 (6 apologies), first word p50 39.5 s, 1 wrong
- LIVE bare 24/24, first word 1.8 s, last word 6.6 s, acceptable 9.0/24
- APP 6.5/24
Also known: 3.8 Live rejects TEXT output (audio + outputAudioTranscription only) and fails on TYPED questions with 1011 (must hear audio). Earlier bare-Live rule: it did not accept thinkingConfig? (L20 notes: 3.8-live's config sets none of the removed options incl. thinking_level) — re-test that.

## Your job
Work ONLY in a new folder `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\et-live-1130\` (copy the harness files you need from `sp\et-live\` and, for the bare-Live arm and the app arm, from wherever et-live/blind.mjs took them — read blind.mjs/analyze.mjs to see). Do not modify `sp\et-live\`.
1. **Model check:** list the Gemini models available to the key (`@google/genai` models.list from MAIN's node_modules, key read in-process from MAIN's `.env` GEMINI_API_KEY — print model NAMES only, never the key). Report every model whose name contains `live` or `extended` or `thinking`, with its supported generation methods. Note anything newer than `gemini-3.8-live` / `gemini-3.8-live-extended-thinking`.
2. **Config probe:** for bare `gemini-3.8-live` and any NEW live model: does setup accept `thinkingConfig.thinkingLevel` (minimal/low/medium/high) now? One short setup per value, record accept/reject code. (Cheap; no grading.)
3. **Re-run** the same 6 pairs, ONE rep, arms interleaved per pair, with the same harness mechanics as et-live/run.mjs (same LIVE_MODE block byte-check, same clips, same extraction rules: answer = first turn of >= 25 words or an error; apologies are holes): ETLOW, ETMED, LIVE bare (no thinkingConfig), and — if step 2 found that bare Live (or a new model) accepts thinking levels — one extra arm per accepted level that differs from the default (max 3 extra arms). If a NEW extended-thinking model exists, run it at low and medium as well (max 2 more arms).
4. **Analyze** timing like et-live/analyze.mjs (answered, apologies, first word / last word after the question audio ended, thinking tokens, words).
5. **Blind packets:** build blind grading packets like et-live/blind.mjs, INCLUDING the same APP answers as the 2026-10-02 batch (anchor) and this run's arms, shuffled with a fresh seed; write key files separately (never into the packet). Prepare the grader prompt exactly as et-live used (frozen grader prompt — find it in et-live; do not edit it). DO NOT grade: the controller dispatches the Opus graders.

## Rules
- Never print the API key, .env contents, prompts or answer texts in your output (counts, ids, timings, codes only). Files on disk may contain answers (that is what the packets are).
- No subagents, no Monitor / tail -f, no git commits, no app start, do not touch MAIN's working tree (read-only use of its node_modules, .env, captured prompts, clips).
- Free tier: keep total Live sessions under ~60; on a 1011/1006 retry a failed setup once; record everything.
- If Google returns errors on most sessions (a bad Live hour), stop after 2 pairs, write that down, and say so — do not burn the run.

## Report
Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\et-live-1130\REPORT.md` (models found, config probe table, timing table side by side with the 10-02 numbers above, packet paths + item counts, anything odd). Return ≤ 12 lines: status, model findings, timing headline, packet paths.
