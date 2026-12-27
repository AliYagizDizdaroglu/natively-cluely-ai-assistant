# bash partd.sh 5|6 : D items with prompt B, unchanged; V and W alternate
if [ $1 = 5 ]; then r="1 2 3 4 5 6"; else r="7 8 9 10 11 12"; fi; ids=""; for k in $r; do n=$(printf '%02d' $k); ids="$ids,V$n,W$n"; done
node ../live4-router/launch/run-with-main-env.mjs run.mjs B p$1 ${ids#,}
