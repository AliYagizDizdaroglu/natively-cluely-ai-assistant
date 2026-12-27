# Task A: save every answer and prompt (branch fix/record-answers, worktree C:\Users\sotka\natively-wt\llama-freeze)
1. L3: text already on screen when an answer is superseded, aborted, stopped or restarted mid-answer is logged (turn, kind, text so far) through the existing log.
2. L4: router text that was not shown (pipeline chosen, dup, unpaired) is logged with turn and kind=hidden.
3. L5: exact prompts saved for ALL answer routes (behavioural, "answer now", screenshot/coding, technical), with turn id if available and the leg/model that prompt was for. Router system instruction text once per session INCLUDING candidate context. Keep promptCapture's current line format; add fields at the end. Never save image bytes in the prompts file. Never save a key or request headers.
4. L6: a screenshot used for an answer is copied (async) into the open recording's folder, with the file name in the log beside the turn. If you need an InterviewArchive method, add only that one small method (Task B edits other parts of that file).
5. H1: interview.md / interview.json mark each answer shown or hidden, with who produced it.
Order of value if something proves large: 1, 3, 5, 4, 2. Report -> R3a-report.md
