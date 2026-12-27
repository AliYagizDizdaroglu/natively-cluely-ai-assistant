# Six-path comparison — result (2026-10-17 ~00:50 TST)
Registration REGISTER-6paths.md rev 2a (sha 80fa2266...1fbd), reviewed READY. Tooling grade6p\ (Opus APPROVED after fix round 1, cal 100/100).
Grading: 124 reused grade4s verdicts + 234 new (6 files x 2 graders), claude-opus-5-5 pinned, memory ABSENT on all; 6 graders died on the usage limit (attempt 1), attempt 2 clean. Anchors (31 A mains re-graded): joint class 30/31 (RH09 differs) -> batches agree.
Output: grade6p\compose-6p.final.out.txt. 47 items = 20 EASY, 11 HARD, 16 FOLLOW-UP. Live = Live answer alone; "rescued" = Live weak/wrong and 3.5-lite correct.

Correct / weak / wrong, ALL items (r1 ; r2), ORACLE labels (REAL labels give the same counts for P1-P6):
| path | ALL r1 | ALL r2 | HARD r1;r2 | FOLLOW-UP r1;r2 | rescued / both-miss r1;r2 | Live start p50 | Live end p50 |
|--|--|--|--|--|--|--|--|
| P1 ET LOW only | 38/3/6 | 37/6/4 | 9/0/2 ; 8/2/1 | 9/3/4 ; 9/4/3 | 7/1 ; 8/1 | 0.8 s | 16.1-16.6 s |
| P2 ET MEDIUM only | 37/4/6 | 37/4/6 | 6/2/3 ; 5/3/3 | 11/2/3 ; 12/1/3 | 8/1 ; 8/1 | 0.9-1.0 s | 17.2-17.7 s |
| P3 bare only | 39/6/2 | 40/5/2 | 8/1/2 ; 9/2/0 | 12/4/0 ; 11/3/2 | 5/2 ; 5/1 | 0.9-1.0 s | 3.5-4.3 s |
| P4 bare, HARD->LOW | 37/4/6 | 37/6/4 | = P1 | = P1 | 8/1 ; 8/1 | 0.9-1.0 s | 8.3-9.9 s (mixed) |
| P5 bare, HARD->MEDIUM | 36/5/6 | 37/4/6 | = P2 | = P2 | 9/1 ; 8/1 | 0.9-1.0 s | 7.0-11.1 s (mixed) |
| P6 bare, HARD->3.5-lite HIGH (today, proxy) | 42/3/0 of 45 | 43/2/0 of 45 | 9/2/0 | 14/0/0 of 14 (A') | — | Live 0.9-1.0 s; 3.5-lite ttft 2.9 s (own instrument) | — |

EASY: every path 19-20/20 correct, 0 wrong.
Reading: Live alone never beats 3.5-lite on HARD or FOLLOW-UP. bare Live is the best Live-only path (2 wrong/47 per rep, fastest); extended thinking adds wrong answers on follow-ups (LOW 3-4, MEDIUM 3) and ~16-18 s answers. With 3.5-lite always in parallel, bare Live leaves 1-2 items/rep where neither is correct and 2 items/rep where Live's FIRST answer is wrong.
Limits: simulation (no hand-off latency; routed paths' follow-ups had full-chain context in the harness); A is one sample (one rep), A' covers 14/16 follow-ups; harness prompt vs app prompt; spoken vs text; 2 reps one day; HARD n 11.
