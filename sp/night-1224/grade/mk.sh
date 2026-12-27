#!/bin/bash
# mk.sh <Letter> : grading set copied from the U set (mix, runner, tally); tally takes the old and new run names
X=$1; sed "s/U\\\${/$X\${/g; s/keyU/key$X/g; s/n1224c/n1225$X/" mixU.mjs > mix$X.mjs
sed "s/U\([12]\)/$X\1/g" run-gradersU.cjs > run-graders$X.cjs
sed "s/'U\([12]\)'/'$X\1'/g; s/keyU/key$X/g; s/replace('U','P')/replace('$X','P')/; s/D={old:W+'[^']*',new:W+([^)]*)}/D={old:W+process.argv[2],new:W+process.argv[3]}/" tallyU.mjs > tally$X.mjs
grep -c "$X" mix$X.mjs run-graders$X.cjs tally$X.mjs; grep -o "D={[^}]*}" tally$X.mjs
