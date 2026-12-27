// Review notes (Opus, APPROVE WITH NOTES): header and its prefix agree on blanks (plain spaces only), and a single `_` + letter is not held.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/llm/verbalStreamFilter.ts';
let s = fs.readFileSync(F, 'utf8');
const rep = (a, b) => { const n = s.split(a).length - 1; if (n !== 1) { console.log('REFUSED: anchor count', n, a); process.exit(2); } s = s.replace(a, b); };
rep('const CUE_HEADER = /^__\\s*[A-Za-z][A-Za-z0-9_ ]*?\\s*__:?$/;', 'const CUE_HEADER = /^__ *[A-Za-z][A-Za-z0-9_ ]*? *__:?$/;   // plain spaces only, as the prefix below (review: a tab made stream != extractCues)');
rep('const CUE_HEADER_PREFIX = /^_{1,2}\\s*([A-Za-z][A-Za-z0-9_ ]*:?)?$/;', 'const CUE_HEADER_PREFIX = /^(_|__ *([A-Za-z][A-Za-z0-9_ ]*:?)?)$/;   // "_x" can never become a header: not held');
fs.writeFileSync(F, s); console.log('patched');
