// Review follow-up tests: a tab inside a header-shaped line (stream must equal extractCues) and a single-underscore line is not held.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/llm/verbalStreamFilter.test.ts';
let s = fs.readFileSync(F, 'utf8');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) { console.log('REFUSED: anchor count', n); process.exit(2); } s = s.replace(a, b); };
rep("'__ x __\\n', '__SPOKEN ANS'];", "'__ x __\\n', '__SPOKEN ANS', '__SPOKEN\\t__\\n'];   // review: a tab once made the stream show what extractCues dropped");
rep("            expect((await runPieces([...`${HB}__SPOKEN ANS`])).out).toBe('__SPOKEN ANS');\n        });",
  "            expect((await runPieces([...`${HB}__SPOKEN ANS`])).out).toBe('__SPOKEN ANS');\n        });\n" +
  "        it('stripCueBlock: a single-underscore line after the block is released at once, not held (review note)', async () => {\n" +
  "            const seen: string[] = [];\n" +
  "            async function* src() { for (const p of [HB, '_e', 'mphasis_ is key']) yield p; }\n" +
  "            for await (const p of stripCueBlock(src())) seen.push(p);\n" +
  "            expect(seen[0]).toBe('_e');\n" +
  "            expect(seen.join('')).toBe('_emphasis_ is key');\n" +
  "        });");
fs.writeFileSync(F, s); console.log('patched');
