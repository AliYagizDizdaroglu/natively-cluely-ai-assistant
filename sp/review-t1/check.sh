#!/usr/bin/env bash
# Throwaway review check for Task 1 (read-only on the repo; writes only under $OUT).
set -u
WT='/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn'
SP='/c/Users/sotka/AppData/Local/Temp/claude/C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a/9c5886c7-cdbd-48af-b8bc-e9275012ec64/scratchpad'
OUT="$SP/review-t1"
DIFF="$WT/.superpowers/sdd/2026-09-30-cue-mode-small-cues/review-721c6fa..4c07ae9.diff"
SPEC="$WT/docs/superpowers/specs/2026-09-30-cue-mode-small-cues.md"
SPIKE="$SP/cue-group/spike6.mjs"
PJSON="$WT/electron/test/golden/interview60.runs/2026-09-30T02-38-22-cuesmoke/interview60.prompts.json"
CR=$'\r'
BS='\"'
DQ='"'
PL='${CUE_MAX_LINES}'
PW='${CUE_MAX_WORDS}'
PS='${CUES_SENTINEL}'
PR='${CUE_SHAPE_RULE}'
TICK='`'

for f in "$DIFF" "$SPEC" "$SPIKE" "$PJSON" "$OUT/e.txt"; do [ -f "$f" ] || { echo "MISSING $f"; exit 2; }; done

one_line() { # file, fixed prefix -> exactly one matching line or refuse
  local n; n=$(grep -F -c -- "$2" "$1")
  if [ "$n" != "1" ]; then echo "REFUSED: prefix found $n times in $1: ${2:0:50}" >&2; exit 3; fi
  local l; l=$(grep -F -- "$2" "$1"); printf '%s' "${l%$CR}"
}

# (C) the pin, from the diff's + line
p='+        expect(CUE_SHAPE_RULE).toBe('"'"
l=$(one_line "$DIFF" "$p"); l=${l#"$p"}; C=${l%"');"}
# (D) the template, from the diff's + line, placeholders resolved at 3/5
p='+export const CUE_SHAPE_RULE = `'
l=$(one_line "$DIFF" "$p"); l=${l#"$p"}; T=${l%"$TICK;"}
D=${T//"$PL"/3}; D=${D//"$PW"/5}
# (A) the spec's verbatim text, §3.1 line 96
l=$(sed -n '96p' "$SPEC"); l=${l%$CR}; l=${l#"  $TICK"}; A=${l%"$TICK"}
# (B) the text spike 6 actually ran (spike6.mjs ONE_FIRST, JS-unescaped)
p='const ONE_FIRST = "'
l=$(one_line "$SPIKE" "$p"); l=${l#"$p"}; l=${l%"\";"}; B=${l//"$BS"/$DQ}
# (E) the controller's text
E=$(cat "$OUT/e.txt"); E=${E%$CR}

for v in A B C D E; do printf '%s' "${!v}" > "$OUT/$v.txt"; done
echo "== lengths and sha256 =="
for v in A B C D E; do printf '%s len=%s sha=%s\n' "$v" "$(wc -c < "$OUT/$v.txt")" "$(sha256sum < "$OUT/$v.txt" | cut -c1-16)"; done
echo "== pairwise cmp against C (the pin) =="
for v in A B D E; do if cmp -s "$OUT/C.txt" "$OUT/$v.txt"; then echo "C == $v"; else echo "C != $v"; cmp "$OUT/C.txt" "$OUT/$v.txt"; fi; done
echo "== template: placeholders and stray digits =="
printf 'CUE_MAX_LINES placeholders: %s\n' "$(grep -o -F "$PL" <<< "$T" | wc -l)"
printf 'CUE_MAX_WORDS placeholders: %s\n' "$(grep -o -F "$PW" <<< "$T" | wc -l)"
stripped=${T//"$PL"/}; stripped=${stripped//"$PW"/}
printf 'digits left after removing placeholders: [%s]\n' "$(tr -cd '0-9' <<< "$stripped")"
printf 'backslashes in template: %s ; in pin: %s ; other ${ in template: %s\n' "$(tr -cd '\\' <<< "$T" | wc -c)" "$(tr -cd '\\' <<< "$C" | wc -c)" "$(grep -o -F '${' <<< "$stripped" | wc -l)"

# The whole CUE_RULE, old side and new side of the diff's template, resolved.
side() { awk -v side="$1" '
  /^ export const CUE_RULE = `\r?$/ { p = 1 }
  p { m = substr($0, 1, 1); t = substr($0, 2); sub(/\r$/, "", t); if ((side == "old" && m != "+") || (side == "new" && m != "-")) print t }
  p && /`;\r?$/ { exit }' "$DIFF"; }
OLDR=$(side old); OLDR=${OLDR#"export const CUE_RULE = $TICK"}; OLDR=${OLDR%"$TICK;"}
NEWR=$(side new); NEWR=${NEWR#"export const CUE_RULE = $TICK"}; NEWR=${NEWR%"$TICK;"}
OLDR=${OLDR//"$PS"/__CUES__}; OLDR=${OLDR//"$PW"/8}; OLDR=${OLDR//"$PL"/5}
NEWR=${NEWR//"$PS"/__CUES__}; NEWR=${NEWR//"$PW"/5}; NEWR=${NEWR//"$PL"/3}; NEWR=${NEWR//"$PR"/$D}
printf 'old CUE_RULE starts with two newlines: %s ; new: %s\n' "$([ "${OLDR:0:2}" = $'\n\n' ] && echo yes || echo no)" "$([ "${NEWR:0:2}" = $'\n\n' ] && echo yes || echo no)"
printf 'remaining ${ in resolved new CUE_RULE: %s\n' "$(grep -o -F '${' <<< "$NEWR" | wc -l)"
printf 'shape rule occurrences in new CUE_RULE: %s\n' "$(grep -o -F -- "$D" <<< "$NEWR" | wc -l)"

# The spike's two edits, applied to the OLD CUE_RULE, must give the NEW one.
q="'"
gs() { local l; l=$(one_line "$SPIKE" "const $1 = $q"); l=${l#"const $1 = $q"}; printf '%s' "${l%"$q;"}"; }
OL1=$(gs OLD_LINE1); NL1=$(gs NEW_LINE1); ORULE=$(gs OLD_RULE)
EXP=${OLDR/"$OL1"/$NL1}; EXP=${EXP/"$ORULE"/$B}
printf '%s' "$EXP" > "$OUT/expected_new_rule.txt"; printf '%s' "$NEWR" > "$OUT/new_rule.txt"; printf '%s' "$OLDR" > "$OUT/old_rule.txt"
printf 'spike anchors in old CUE_RULE: line1=%s rule=%s\n' "$(grep -c -F -- "$OL1" "$OUT/old_rule.txt")" "$(grep -c -F -- "$ORULE" "$OUT/old_rule.txt")"
if cmp -s "$OUT/expected_new_rule.txt" "$OUT/new_rule.txt"; then echo "NEW CUE_RULE == spike edits applied to OLD CUE_RULE"; else echo "NEW CUE_RULE != spike edits applied to OLD"; cmp "$OUT/expected_new_rule.txt" "$OUT/new_rule.txt"; fi

# The captured prompt the spike edited carries the OLD CUE_RULE verbatim (JSON-escaped newlines).
J=${OLDR//$'\n'/\\n}
printf '%s\n' "$J" > "$OUT/old_rule.json.frag"
printf 'lines of the captured prompts.json holding the old CUE_RULE verbatim: %s\n' "$(grep -c -F -f "$OUT/old_rule.json.frag" "$PJSON")"
printf 'of which end the string right after it: %s\n' "$(grep -c -F -- "$J\"" "$PJSON")"
# Calibration: a one-character mutation of the fragment must not be found.
printf '%s\n' "${J/always./alwayz.}" > "$OUT/mut.frag"
printf 'calibration (mutated fragment, expect 0): %s\n' "$(grep -c -F -f "$OUT/mut.frag" "$PJSON")"
