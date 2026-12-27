#!/bin/bash
# Spike grader (throwaway): one pinned Opus grader per arm, the flights' dispatch text and frozen grader prompt, fresh cwd outside the project,
# --setting-sources project,local (memory ABSENT), tools Read/Write/Edit only. Usage: bash grade-arm.sh <arm>
ARM="$1"
LAB="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike"
RUNW='C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\local-spike\run\2026-11-02T17-46-22-b1-final'
PAIRS="$RUNW\\interview60.judge.pairs.$ARM.json"
VERD="$RUNW\\interview60.judge.verdicts.$ARM.json"
GP='C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.grader-prompt.md'
CWD="$LAB/grading/$ARM-a1"; mkdir -p "$CWD"; cd "$CWD" || exit 9
PROMPT="You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: $GP

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not \"improve\" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = $PAIRS
<VERDICTS_FILE> = $VERD

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`$ARM\`, the number of items graded, and the count of each verdict class you assigned."
GPP=$(echo "$GP" | sed 's#\\#/#g; s#^C:#//c#'); PP=$(echo "$PAIRS" | sed 's#\\#/#g; s#^C:#//c#'); VP=$(echo "$VERD" | sed 's#\\#/#g; s#^C:#//c#')
claude -p "$PROMPT" --model claude-opus-5-5 --output-format json --permission-mode dontAsk --tools Read,Write,Edit --strict-mcp-config --setting-sources project,local \
  --allowed-tools "Read($GPP)" "Read($PP)" "Edit($VP)" > "$LAB/grading/$ARM.result.json" 2> "$LAB/grading/$ARM.err.txt"
echo "claude exit $?"
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("session",r.session_id,"is_error",r.is_error,"result:",String(r.result).slice(0,300));' "$LAB/grading/$ARM.result.json"
