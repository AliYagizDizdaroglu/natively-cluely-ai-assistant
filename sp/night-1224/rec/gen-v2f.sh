#!/bin/bash
# gen-v2f.sh <label> <sha>: V2 flight launcher = the g1 launcher + NATIVELY_PIPELINE=2
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/night-1224/rec"; node gen-g1.mjs $1 $2 || exit 1; cd ../../live4-router/launch
python - "$1" <<'P'
import sys;k=sys.argv[1];p=f'launch-{k}.cmd';b=open(p,'rb').read();a=b'set NATIVELY_ARCHIVE=1\r\n';assert b.count(a)==1
b=b.replace(a,a+b'set NATIVELY_PIPELINE=2\r\n').replace(f'auto {k}-v1'.encode(),f'auto {k}-v2'.encode());assert f'auto {k}-v2'.encode() in b;open(p,'wb').write(b)
P
node guards-$1.mjs; diff launch-g1.cmd launch-$1.cmd | grep '^>' | grep -v "$1.launcher\|$1-launcher" | cut -c1-200
