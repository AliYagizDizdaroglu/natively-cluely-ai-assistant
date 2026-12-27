# 4-source HARD-question check — result (2026-10-14 ~02:30 TST)
Prereg PREREGISTER-4source.md rev 2a (sha 4f715d17...c444), reviewed (F1-F13 + N1 closed). Tooling grade4s\ (Opus APPROVED after fix round 1, cal 60/60).
Grading: 8 graders claude-opus-5-5 pinned, memory ABSENT on all (+3 probes); 4s-2.g1/g2 and 4s-3.g1/g2 attempt 1 died on the usage limit, attempt 2 clean. Output grade4s\score-4s.final.out.txt.
Sources (31 live40 mains: EASY 20, HARD 11): A 3.5-lite HIGH (r2 control), B plain 3.8 Live (bare-r1), C ET LOW r1, D ET MEDIUM r1.

| | EASY acc/wrong | HARD acc/wrong | HARD with fallback | decision |
|--|--|--|--|--|
| A | 20/0 | 9/0 | — | baseline |
| B | 19/0 | 8/2 | 8/2 (0 subst) | NOT A CANDIDATE (wrong 2 > 0) |
| C | 20/0 | 9/2 | 9/1 (1 subst) | NOT A CANDIDATE (wrong; apology seen at 12.0 s) |
| D | 20/0 | 6/3 | 9/0 (3 subst) | NOT A CANDIDATE (apology seen at 7.8/8.3 s p50/p90 > 3 s) |

Latency (reported, not gating; instruments differ): start p50 A 2780 ms from request send; B 936, C 1015, D 1136 ms from clip end. End p50 A 2915; B 4612; C 17583; D 17740.
Limits: one run per Live source; HARD n 11 (one item = 9 points); spoken vs text style; Live arms use the et10 harness prompt; each pairs file holds 2-4 answers to one question (relative grading possible).
Reading: with fallback, D ties A on HARD (9/0) but the fallback fires ~8 s late; B is fastest but makes wrong claims on HARD (2/11). No Live variant replaces 3.5-lite HIGH on HARD under the registered rule.
