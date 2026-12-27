#!/usr/bin/env bash
# Throwaway: compare the brief's code blocks with the new side of the diff, byte for byte.
set -u
WT='/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn'
D="$WT/.superpowers/sdd/2026-09-30-cue-mode-small-cues"
DIFF="$D/review-721c6fa..4c07ae9.diff"
BRIEF="$D/task-1-brief.md"
OUT='/c/Users/sotka/AppData/Local/Temp/claude/C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a/9c5886c7-cdbd-48af-b8bc-e9275012ec64/scratchpad/review-t1'

# new side of the diff between two diff-file line numbers (inclusive): drop '-' lines, strip the marker
newside() { sed -n "$1,$2p" "$DIFF" | tr -d '\r' | awk '{ m = substr($0, 1, 1); if (m != "-") print substr($0, 2) }'; }
brief() { sed -n "$1,$2p" "$BRIEF" | tr -d '\r'; }

cmpit() { # name, brief-from, brief-to, diff-from, diff-to
  brief "$2" "$3" > "$OUT/$1.brief"; newside "$4" "$5" > "$OUT/$1.diff"
  if cmp -s "$OUT/$1.brief" "$OUT/$1.diff"; then echo "$1: IDENTICAL ($(wc -l < "$OUT/$1.brief") lines)"; else echo "$1: DIFFERS"; diff "$OUT/$1.brief" "$OUT/$1.diff" | head -n 20; fi
}
# Step 1 test block: brief 21-43 vs diff 53-79 (describe .. end of the second it)
cmpit test 21 43 53 79
# Step 3 constants block: brief 73-90 vs diff 106-125
cmpit consts 73 90 106 125
# Step 3 CUE_RULE doc: brief 96-104 vs diff 133-141
cmpit ruledoc 96 104 127 141
# Step 5 metrics line: brief 145 vs diff 178
cmpit metrics 145 145 178 178
# Step 1 import line: brief says the list becomes this
printf 'import line in diff: '; sed -n '29p' "$DIFF" | tr -d '\r'
# Calibration: a known-different pair must report DIFFERS
cmpit calib 21 43 54 80
