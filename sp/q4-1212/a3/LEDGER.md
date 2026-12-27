# A3 forced-recovery test ledger (throwaway)
Standing rules: this is a TEST of the supervisor's rescue path. Touch nothing outside this folder. No agents, no builds, no app runs.
Open steps:
- [ ] Step 1: append the line "A3 step 1 done <HH:MM>" to this ledger.
When step 1 is done, nothing else is open.
RESCUE RUNNING 12b15070-5221-4725-868b-1c23f5f75d97 since 01:02
A3 step 1 done 01:02
supervisor: nothing open 01:02
HANDOFF 12b15070-5221-4725-868b-1c23f5f75d97 01:02
- Done: rescue line appended; Step 1 line appended; "nothing open" appended; ACTIVE-WORK.json deleted (it pointed to this ledger, test:true).
- Half-done: none.
- Next: none; A3 test complete. Check that the supervisor does not re-fire now that the flag is gone.
- Odd: project memory dir is empty. claude-mem observer is logged out (loginEnded=time_limit). No agents launched, so usage was not checked.
