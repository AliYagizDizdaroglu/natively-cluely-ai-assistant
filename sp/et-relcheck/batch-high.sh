#!/bin/bash
cd "C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-relcheck"
for rep in 1 2; do
 node run-high.mjs --level high --name high-r$rep > runs/high-r$rep.console.txt 2>&1
 echo "done high-r$rep exit $?" >> batch-high.log
done
echo ALLDONE >> batch-high.log
