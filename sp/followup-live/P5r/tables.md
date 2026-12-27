## Per run
| run | grp | M min | disp | undisp (gaps) | spoke-for lines strict / cons | blocked turns lo / up | blocked-Live lo / up (drill excl) | incl drill lo / up | per h lo / up | longest cascade lo / up | late supersedes | late lower bound | not visible (row-5 turns) | drill closes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-10-06T22-25-42-router-smoke | live40 | 19.6 | 49 | 2 | 0 / 0 | 23 / 47 | 0 / 1 | 0 / 1 | 0.00 / 3.06 | 3 / 25 | 0 | 0 | 1 | 0 |
| 2026-10-06T23-01-59-router-smoke | live40 | 19.6 | 49 | 2 | 1 / 1 | 8 / 19 | 3 / 7 | 3 / 7 | 9.19 / 21.45 | 3 / 6 | 0 | 0 | 21 | 0 |
| 2026-10-07T00-22-47-router-default-r1 | live40 | 19.6 | 49 | 2 | 1 / 1 | 4 / 11 | 0 / 2 | 0 / 2 | 0.00 / 6.13 | 1 / 3 | 0 | 0 | 22 | 0 |
| 2026-10-08T22-22-41-b1-smoke | live40 | 19.6 | 49 | 1 | 1 / 1 | 5 / 13 | 0 / 4 | 0 / 4 | 0.00 / 12.26 | 2 / 4 | 0 | 0 | 20 | 1 |
| 2026-10-11T18-43-32-b1-final | live40 | 19.6 | 48 | 2 | 1 / 1 | 4 / 18 | 2 / 7 | 2 / 7 | 6.13 / 21.45 | 2 / 3 | 0 | 0 | 20 | 0 |
| 2026-10-12T06-19-43-st25-smoke | st25 | 14.9 | 18 | 14 | 3 / 3 | 8 / 8 | 0 / 0 | 0 / 0 | 0.00 / 0.00 | 3 / 3 | 0 | 2 | 3 | 0 |
| 2026-10-12T17-38-08-st25-smoke | st25 | 10.2 | 15 | 18 | 11 / 11 | 5 / 6 | 1 / 1 | 1 / 1 | 5.85 / 5.85 | 3 / 3 | 0 | 0 | 2 | 0 |
| 2026-10-12T21-26-53-st25-smoke | st25 | 14.2 | 17 | 15 | 13 / 14 | 7 / 11 | 2 / 2 | 2 / 2 | 8.43 / 8.43 | 3 / 5 | 0 | 0 | 4 | 0 |
| 2026-10-13T03-23-31-b1-final-r2 | live40 | 19.6 | 49 | 2 | 1 / 1 | 4 / 14 | 0 / 3 | 0 / 3 | 0.00 / 9.19 | 2 / 6 | 0 | 1 | 19 | 0 |
| 2026-10-23T03-23-26-b1-final-r3 | live40 | 19.6 | 49 | 2 | 0 / 0 | 8 / 11 | 2 / 3 | 2 / 3 | 6.13 / 9.19 | 3 / 3 | 0 | 0 | 22 | 0 |
| 2026-10-26T05-22-19-b1-smoke | live40 | 19.6 | 49 | 2 | 0 / 0 | 2 / 7 | 0 / 2 | 0 / 2 | 0.00 / 6.13 | 1 / 2 | 0 | 0 | 22 | 1 |
| 2026-10-26T17-33-25-b1-smoke | live40 | 19.6 | 48 | 3 | 1 / 1 | 4 / 17 | 0 / 6 | 0 / 6 | 0.00 / 18.38 | 2 / 8 | 0 | 1 | 19 | 1 |

## Blocks by event (first match in table order), lower / upper: every blocked dispatched turn
| run | prev-missing | prev-pending | prev-undispatched | prev-undispatched-late | prev-appended | prev-open | prev-superseded | prev-unshown | stray-output | router-change |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-10-06T22-25-42-router-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 23 / 47 | 0 / 0 | 0 / 0 |
| 2026-10-06T23-01-59-router-smoke | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 7 / 18 | 0 / 0 | 0 / 0 |
| 2026-10-07T00-22-47-router-default-r1 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 2 / 9 | 0 / 0 | 1 / 1 |
| 2026-10-08T22-22-41-b1-smoke | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 4 / 12 | 0 / 0 | 0 / 0 |
| 2026-10-11T18-43-32-b1-final | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 3 / 17 | 0 / 0 | 0 / 0 |
| 2026-10-12T06-19-43-st25-smoke | 0 / 0 | 0 / 0 | 3 / 3 | 2 / 2 | 0 / 0 | 0 / 0 | 0 / 0 | 2 / 2 | 0 / 0 | 1 / 1 |
| 2026-10-12T17-38-08-st25-smoke | 0 / 0 | 0 / 0 | 4 / 4 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 2 | 0 / 0 | 1 / 0 |
| 2026-10-12T21-26-53-st25-smoke | 0 / 0 | 0 / 0 | 6 / 6 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 5 | 0 / 0 | 0 / 0 |
| 2026-10-13T03-23-31-b1-final-r2 | 0 / 0 | 0 / 0 | 1 / 1 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 11 | 0 / 0 | 1 / 1 |
| 2026-10-23T03-23-26-b1-final-r3 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 8 / 11 | 0 / 0 | 0 / 0 |
| 2026-10-26T05-22-19-b1-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 1 / 6 | 0 / 0 | 0 / 0 |
| 2026-10-26T17-33-25-b1-smoke | 0 / 0 | 0 / 0 | 1 / 1 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 14 | 0 / 0 | 1 / 1 |

## Blocks by event, only turns whose logged decision was row 5 (blocked Live answers, drill-direct included), lower / upper
| run | prev-missing | prev-pending | prev-undispatched | prev-undispatched-late | prev-appended | prev-open | prev-superseded | prev-unshown | stray-output | router-change |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-10-06T22-25-42-router-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 1 | 0 / 0 | 0 / 0 |
| 2026-10-06T23-01-59-router-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 3 / 7 | 0 / 0 | 0 / 0 |
| 2026-10-07T00-22-47-router-default-r1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 2 | 0 / 0 | 0 / 0 |
| 2026-10-08T22-22-41-b1-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 4 | 0 / 0 | 0 / 0 |
| 2026-10-11T18-43-32-b1-final | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 2 / 7 | 0 / 0 | 0 / 0 |
| 2026-10-12T06-19-43-st25-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 2026-10-12T17-38-08-st25-smoke | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| 2026-10-12T21-26-53-st25-smoke | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 |
| 2026-10-13T03-23-31-b1-final-r2 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 3 | 0 / 0 | 0 / 0 |
| 2026-10-23T03-23-26-b1-final-r3 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 2 / 3 | 0 / 0 | 0 / 0 |
| 2026-10-26T05-22-19-b1-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 2 | 0 / 0 | 0 / 0 |
| 2026-10-26T17-33-25-b1-smoke | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 6 | 0 / 0 | 0 / 0 |

## Blocked Live answers by event and group (sum of the table above), lower / upper
| group | prev-missing | prev-pending | prev-undispatched | prev-undispatched-late | prev-appended | prev-open | prev-superseded | prev-unshown | stray-output | router-change |
|---|---|---|---|---|---|---|---|---|---|---|
| live40 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 7 / 35 | 0 / 0 | 0 / 0 |
| st25 | 0 / 0 | 0 / 0 | 2 / 2 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 1 / 1 | 0 / 0 | 0 / 0 |

## Per group
| group | runs | M hours | blocked-Live lo (drill excl) | up (drill excl) | per hour lo | per hour up | lo incl drill | up incl drill | STOP (lo > 2/h) |
|---|---|---|---|---|---|---|---|---|---|
| live40 | 9 | 2.94 | 7 | 35 | 2.38 | 11.91 | 7 | 35 | STOP |
| st25 | 3 | 0.66 | 3 | 3 | 4.57 | 4.57 | 3 | 3 | STOP |

Total over 12 runs: blocked-Live lower (drill excluded) = 10, upper = 38; incl. drill-direct: lower 10, upper 38; hours 3.59
Blocked dispatched turns (any logged row) lower 82, upper 182 of 489 dispatched.
Logged row-5 (shown Live) turns in total: 175; dup lines 8, before q_at 0; negative live_first_ms 4.
Longest cascade (any run) lower 3, upper 25; late supersedes 0; prev-undispatched-late lower bound 4 (not visible: 175 row-5 turns).
Drill-direct blocks excluded from the lower count: 0 (blocked Live answers), reported; drill closes in the logs: 3.
Meeting lines: 1,1,1,1,1,1,1,1,1,1,1,1 (each run has exactly 1).

## Report-only variants (NOT the registered reading): blocked-Live lower / upper per group
| variant | live40 lo / up | live40 per h lo | st25 lo / up | st25 per h lo | total lo |
|---|---|---|---|---|---|
| neither amendment (= P5 reading; must reproduce P5: live40 15/43, st25 5/5) | 15 / 43 | 5.11 | 5 / 5 | 7.61 | 20 |
| (a) only (b off) | 7 / 35 | 2.38 | 3 / 3 | 4.57 | 10 |
| (b) only (a off) | 15 / 43 | 5.11 | 5 / 5 | 7.61 | 20 |
| registered: (a) + (b) | 7 / 35 | 2.38 | 3 / 3 | 4.57 | 10 |

Dup lines: 8 total; id = the dispatch before the line 8; id = the next dispatch 0; neither 0.
