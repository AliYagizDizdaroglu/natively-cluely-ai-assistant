cd "$(dirname "$0")/.."
node run-app.mjs --level bare --system-file answerprompt/answer-system.txt --only C02,C03 --name ans-spike > runs/ans-spike.console.txt 2>&1
echo exit $? > answerprompt/spike.done
