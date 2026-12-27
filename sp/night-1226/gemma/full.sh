#!/bin/bash
cd "$(dirname "$0")"; g(){ GX="--swa-full -ctk q8_0 -ctv q8_0 -ub 512" node bench.mjs GEMMA 126 $1 > out/$1.console.txt 2>&1; }; q(){ node bench.mjs QWEN4 126 $1 > out/$1.console.txt 2>&1; }
s(){ echo "$(date +%H:%M) $1 $(grep SUMMARY out/$1.console.txt | sed 's/"openApps.*//' | cut -c1-700)"; }
g G-r1; s G-r1; q Q-r1; s Q-r1; g G-r2; s G-r2; q Q-r2; s Q-r2; echo FULL DONE
