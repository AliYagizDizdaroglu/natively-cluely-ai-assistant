// Direct tab test (the fuzz entry did not fail on the pre-review regex): char-by-char stream must equal extractCues for a tab inside the header.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/llm/verbalStreamFilter.test.ts';
let s = fs.readFileSync(F, 'utf8');
const a = "        it('stripCueBlock: a single-underscore line after the block is released at once, not held (review note)', async () => {";
if (s.split(a).length !== 2) { console.log('REFUSED: anchor'); process.exit(2); }
s = s.replace(a, "        it('stripCueBlock char by char equals extractCues when a tab sits inside a header-shaped line (review note)', async () => {\n" +
  "            const text = `${HB}__SPOKEN\\t__\\nI would.`;\n" +
  "            expect((await runPieces([...text])).out).toBe(extractCues(text).prose);\n" +
  "        });\n" + a);
fs.writeFileSync(F, s); console.log('patched');
