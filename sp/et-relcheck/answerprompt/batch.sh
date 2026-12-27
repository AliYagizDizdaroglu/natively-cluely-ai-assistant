cd "$(dirname "$0")/.."
for r in 1 2; do
  node run-app.mjs --level bare --system-file answerprompt/answer-system.txt --name ans-r$r > runs/ans-r$r.console.txt 2>&1
  echo "ans-r$r exit $?" >> answerprompt/batch.done
done
node analyze.mjs bare-r1 bare-r2 ans-r1 ans-r2 > answerprompt/analyze.txt 2>&1
echo finished >> answerprompt/batch.done
