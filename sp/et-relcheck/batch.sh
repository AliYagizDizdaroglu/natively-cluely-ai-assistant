#!/bin/bash
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-relcheck"
for spec in low:1 medium:1 low:2 medium:2; do
  lvl=${spec%%:*}; rep=${spec##*:}
  node run.mjs --level $lvl --name ${lvl}-r${rep} > runs/${lvl}-r${rep}.console.txt 2>&1
  echo "done ${lvl}-r${rep} exit $?" >> batch.log
done
echo ALLDONE >> batch.log
