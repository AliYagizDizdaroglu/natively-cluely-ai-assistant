#!/bin/bash
# gen-drill.sh <drill> <version 1|2> <label> <full sha of the checkout>
# The launcher of one drill: the flight launchers' template (launch-n24c.cmd) through night-1224/rec/gen-rec.mjs, with the same
# guards, gate and environment. Everything is written under drills/work/; live4-router/launch is only read. Ends with the guard chain.
# --dry: the launcher is made in a folder of its own, put through the guards, and removed: nothing is left that could be started.
# Refusals exit 12 (arguments), 14 (guards not run), 15 (anything failed), 16 (the build has no screenshot backup: drill 11).
set -e
trap 'exit 15' ERR
DRY=0; A=()
for a in "$@"; do
  case "$a" in
    --dry) DRY=1;;
    -*) echo "unknown option $a: refused"; exit 12;;
    *) A+=("$a");;
  esac
done
[ ${#A[@]} -eq 4 ] || { echo "usage: gen-drill.sh <drill> <version> <label> <sha> [--dry]"; exit 12; }
set -- "${A[@]}"
D="$(cd "$(dirname "$0")" && pwd)"; LAB="$(cd "$D/../.." && pwd)"
[[ "$3" =~ ^[a-z0-9]+$ ]] || { echo "label: lower-case letters and digits only"; exit 12; }
W="$D/work"
if [ $DRY = 1 ]; then mkdir -p "$D/work"; W="$(mktemp -d "$D/work/dry.XXXXXX")"; trap 'rm -rf "$W"' EXIT; fi
H="$W/live4-router/launch"; R="$W/night-1224/rec"; mkdir -p "$H" "$R/out"
for f in launch-n24c.cmd register-n24c.ps1 guards-n24c.mjs run-with-main-env.mjs machine-gate.ts3.mjs audio-peak.ps1 wait-idle.mjs idle-ms.ps1 run-hidden.vbs; do cp "$LAB/live4-router/launch/$f" "$H/$f"; done
mapfile -t SETS < <(cd "$D" && node drill-run.mjs --env "$1" "$2" | tr -d '\r')
[ ${#SETS[@]} -gt 0 ] || { echo "no switches for drill $1"; exit 12; }
(cd "$R" && node "$LAB/night-1224/rec/gen-rec.mjs" "$3" "$4" '..\..\..\drill-run' "${SETS[@]}")
# the machine check with codes 31 and 32, by name
sed -b -i 's/machine-gate\.mjs/machine-gate.ts3.mjs/g' "$H/launch-$3.cmd"
if grep -q 'machine-gate\.mjs' "$H/launch-$3.cmd"; then echo "the launcher still calls the old machine check"; exit 15; fi
(cd "$D" && node -e "import('./lib.mjs').then((m) => m.addReaderGuard(process.argv[1], process.argv[2]))" "$1" "$H/launch-$3.cmd")
# the guard chain reads the flight checkout: not between 10:55 and 14:30 on 27 Dec, when the pair flies there
now=$(date +%Y%m%d%H%M)
if [ "$now" -ge 202612271055 ] && [ "$now" -lt 202612271430 ]; then echo "GUARDS NOT RUN: the flight checkout is closed until 14:30 today"; exit 14; fi
out=$(cd "$H" && GIT_OPTIONAL_LOCKS=0 node "guards-$3.mjs"); echo "$out"
if echo "$out" | grep -qE "real: 19( |$)"; then
  rm -f "$H/launch-$3.cmd" "$H/register-$3.ps1" "$H/guards-$3.mjs"
  echo "SKIPPED: drill $1 needs the screenshot backup; the build in the flight checkout does not hold it"; exit 16
fi
echo "$out" | grep -q "real: 0 GUARDS_ALL_PASSED" || { echo "GUARDS FAILED: do not fly this launcher"; exit 15; }
echo "$out" | grep -q "wrong commit: 0" && { echo "GUARDS DID NOT REFUSE A WRONG COMMIT"; exit 15; }
exit 0
