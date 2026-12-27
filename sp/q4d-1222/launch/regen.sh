#!/bin/sh
# regen.sh <old8> : regenerate every q4d launcher for wt-n5 HEAD and prove the guards
cd "/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4d-1222/launch"
H=$(git -C "/c/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5" rev-parse HEAD)
node gen-launchers.mjs --commit $H >/dev/null && rm -f launch-step1-app.cmd
sed -i -E "s/good\.replace\('[0-9a-f]{8}'/good.replace('$(echo $H | cut -c1-8)'/" guards.mjs && node guards.mjs
node -e "
const fs=require('fs');const s=fs.readFileSync('launch-smoke.cmd','latin1');for(const k of ['quit','crash']){let t=s.split('probe-run.mjs').join(k+'-run.mjs').split('smoke.launcher.log').join(k+'.launcher.log').split('natively-q4d-smoke-launcher-error').join('natively-q4d-'+k+'-launcher-error');t=t.replace(/^.*check-probe\.mjs\" --latest.*\r\n/m,'').replace('set CHECK_EXIT=%errorlevel%','set CHECK_EXIT=%RUN_EXIT%');fs.writeFileSync('launch-'+k+'.cmd',t,'latin1');}"
rm -f "$TEMP"/natively-q4d-*-launcher-error.log; echo "launchers for $H"
