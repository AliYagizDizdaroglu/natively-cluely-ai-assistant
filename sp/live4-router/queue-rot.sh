# queue.sh "<variant rep K maxParallel segs...>" ...  one group after another; each segment retries once on a refused session
one() { timeout 700 node rot.mjs $1 $2 $3 $4 > raw/rot-$ROT-$1.$2.$3.out 2>&1; grep -q "NO SETUP" raw/rot-$ROT-$1.$2.$3.out && { sleep 20; timeout 700 node rot.mjs $1 $2 $3 $4 > raw/rot-$ROT-$1.$2.$3.out 2>&1; }; true; }
for g in "$@"; do set -- $g; v=$1; r=$2; k=$3; shift 3; for s in "$@"; do one $v $r $s $k & done; wait; sleep 3; echo "$(date +%H:%M:%S) $g: refused $(grep -l 'NO SETUP' raw/$v.$r.*.out 2>/dev/null | wc -l)"; done
