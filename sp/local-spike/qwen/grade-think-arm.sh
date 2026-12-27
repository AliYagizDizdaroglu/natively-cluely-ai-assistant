#!/bin/bash
# 2026-11-11 thinking arms: one pinned Opus grader per arm (same dispatch text and frozen grader prompt as
# bundle-1\flight\grade-r6\grade-qwen-q.sh, which graded r6's Qwen arm), fresh cwd, --setting-sources project,local
# (memory ABSENT), tools Read/Write/Edit only. Usage: bash grade-think-arm.sh <arm>   (grades <arm>-q pairs)
ARM="$1-q"
LAB="C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/local-spike/qwen/grade-think"
PAIRS='C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-11-04T12-59-46-b1-final\interview60.judge.pairs.'"$ARM"'.json'
VERD='C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\local-spike\qwen\grade-think\verdicts\verdicts.'"$ARM"'.json'
GP='C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.grader-prompt.md'
CWD="$LAB/grading/$ARM-a1"; mkdir -p "$CWD" "$LAB/verdicts"; cd "$CWD" || exit 9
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
  --allowed-tools "Read($GPP)" "Read($PP)" "Edit($VP)" "Write($VP)" > "$LAB/grading/$ARM.result.json" 2> "$LAB/grading/$ARM.err.txt"
echo "claude exit $?"
node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log("session",r.session_id,"is_error",r.is_error,"result:",String(r.result).slice(0,200));' "$LAB/grading/$ARM.result.json"
