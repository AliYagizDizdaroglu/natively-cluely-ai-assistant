// node swap-regex.cjs old|new : toggles the two header regexes between the 40c20b11 versions (old) and the review versions (new). Calibration only.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/llm/verbalStreamFilter.ts';
const OLD = ['const CUE_HEADER = /^__\\s*[A-Za-z][A-Za-z0-9_ ]*?\\s*__:?$/;', 'const CUE_HEADER_PREFIX = /^_{1,2}\\s*([A-Za-z][A-Za-z0-9_ ]*:?)?$/;'];
const NEW = ['const CUE_HEADER = /^__ *[A-Za-z][A-Za-z0-9_ ]*? *__:?$/;   // plain spaces only, as the prefix below (review: a tab made stream != extractCues)', 'const CUE_HEADER_PREFIX = /^(_|__ *([A-Za-z][A-Za-z0-9_ ]*:?)?)$/;   // "_x" can never become a header: not held'];
const [from, to] = process.argv[2] === 'old' ? [NEW, OLD] : [OLD, NEW];
let s = fs.readFileSync(F, 'utf8');
for (let i = 0; i < 2; i++) { const n = s.split(from[i]).length - 1; if (n !== 1) { console.log('REFUSED: anchor', i, 'count', n); process.exit(2); } s = s.replace(from[i], to[i]); }
fs.writeFileSync(F, s); console.log('regexes now', process.argv[2]);
