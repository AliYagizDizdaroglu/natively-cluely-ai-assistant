# bash part.sh <arm> <part 1-4>
p=$2; ids=""; for k in 1 2 3; do n=$(printf '%02d' $(( (p-1)*3 + k ))); ids="$ids,U$n,C$n,S$n,O$n,L$n"; done
node ../live4-router/launch/run-with-main-env.mjs run.mjs $1 p$p ${ids#,}
