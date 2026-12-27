cd "/c/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-relcheck"
for r in 1 2; do node run-app.mjs --level bare --system-file appprompt/app-system.txt --name app-r$r > runs/app-r$r.console.txt 2>&1; done
node analyze.mjs bare-r1 bare-r2 app-r1 app-r2 > appprompt/analyze.txt 2>&1
echo done > appprompt/batch.done
