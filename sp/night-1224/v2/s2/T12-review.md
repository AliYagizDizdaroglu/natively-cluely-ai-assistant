# T12 review (fresh Opus, head a5dcc82d; its reply, saved by the coordinator): READY FOR SMOKE no
MF1 follower.ts:46: a new "?" question built only from T1's words is dropped as follow-repeat, even after 4 Live said "question" ("...design a database that has to scale across regions" then "How would you scale the database?").
MF2 follower.ts:59 (`leaderAnswered || !asks`): T1's answer fails, the interviewer repeats "Walk me through..." without "?": nothing sent (test interviewerTurn.follower.test.ts:222 pins it).
SF1 same line: repeat while T1's answer is pending, then that answer fails: nothing sent.
SF2 interviewerTurn.ts:729: after 2->1 on a dispatched follower the next final replaces the joined answer without T1's text. Put t.follows.text in front.
SF3 3 of 19 mutants survive: `!silent` in the seal (interviewerTurn.ts:785), `fromLive` carried over a silent follower (:781), `n.joins = t.joins` (spotter.ts takesPlace).
Fine: Version 1 unchanged by reading; R4 merge never touches a started answer or drops an own-words question; size right. 298/298 targeted.
## RULINGS (coordinator): a second answer costs a line on screen, a lost question costs the interview.
R2'' replaces R2': send nothing for a repeat ONLY IF ALL hold: own words 4+; no new content word; near-equal (deduper threshold; for a joined T1 compare with its last part too) to T1's sent text; AND T1's answer already has text on screen (first token seen). If the code cannot tell cheaply that text is on screen, use "answer finished". In every other case it goes out, "?" or not. fromLive T1: no-new-content-word is replaced by the threshold, the other conditions stay.
SF2 and SF3: do them.
# Re-check at f6537a90: READY FOR SMOKE yes. MF1 MF2 SF1 SF3 closed; V1 identical on 4,000 random scripts (7,437 dispatches). Three narrow holes left (interviewerTurn.ts:736 after 2->1 + "Okay."; main.ts:3146 fast failure marks shown; Ctrl+R leaves `shown`): sent to the builder, close before the flight pair.
