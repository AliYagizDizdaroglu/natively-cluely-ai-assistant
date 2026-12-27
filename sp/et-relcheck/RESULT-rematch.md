# Rematch — plain 3.8 Live with the app's answering prompt vs today's path (2026-10-17 ~07:00 TST)
Registration REGISTER-rematch.md rev 3b (sha 01409ee5...8ab38c), reviewed; tooling grade-rm\ (cal 141/141, rebuilt under rev 3b, key 495cbc37 unchanged). 10 graders + 3 probes, claude-opus-5-5 pinned, memory ABSENT on all. Drift gate OK (1 joint-class change of 45 anchors).
Live source: ans-r1/ans-r2 = plain gemini-3.8-live with 3.5-lite HIGH's answering system instruction from the r2 flight (long variant, cue block included and stripped before grading; answer-system.txt sha 4d93c8d6...). A first attempt with the Live ROUTER instruction was stopped and voided (appprompt\VOID.txt).

VERDICT: NOT a candidate — today's path stays (r1 fails clauses a, c; r2 fails a, b, c).

Common set 45 items (EF02, EF07 excluded on both sides); correct/weak/wrong:
| | EASY 20 | HARD 11 | FOLLOW-UP 14 | ALL 45 |
|--|--|--|--|--|
| P3app r1 (Live, app prompt) | 20/0/0 | 9/2/0 | 10/4/0 | 39/6/0 |
| P3app r2 | 20/0/0 | 7/2/2 | 9/4/1 | 36/6/3 |
| P6-REAL (today, proxy) r1 = r2 | 20/0/0 | 11/0/0 | 14/0/0 | 45/0/0 |
| P3 (Live, harness prompt) r1 ; r2 | 19/1/0 ; 20/0/0 | 8/1/2 ; 9/2/0 | 11/3/0 ; 10/3/1 | 38/5/2 ; 39/5/1 |
Latency (Live, clip end): app prompt start p50 0.76/0.73 s, end 3.3/3.2 s (harness prompt 0.89/0.97, 4.3/3.5 s). A ttft 2.8 s from request send (not comparable).
Reading: the app prompt made Live slightly better on EASY and faster, not better on HARD or follow-ups; the gap to 3.5-lite is on follow-ups (9-10 vs 14 of 14) and HARD (7-9 vs 11 of 11).
Limits: A graded 11/11 HARD in this batch vs 9/11 in grade4s (mixed packets, lenient graders) — the gap is partly grader context; P6 is a proxy (no hedge/router/hand-off); harness, not the app; spoken vs text; 2 reps one day.
