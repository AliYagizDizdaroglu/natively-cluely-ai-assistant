// fix-1121 step 2: strip backticks on the Live display path (routerArbiter.sendLiveToken: every shown Live token, so the final,
// the capture and the history, which all read shownText, follow). Exact-anchor replace; refuses if the anchor is missing or patched.
const fs = require('fs');
const F = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818/electron/services/routerArbiter.ts';
let s = fs.readFileSync(F, 'utf8');
const OLD = [
  '  private sendLiveToken(t: Turn, out: string): void {',
  '    if (!out) return;',
].join('\n');
const NEW = [
  '  private sendLiveToken(t: Turn, raw: string): void {',
  "    // fix-1121: a spoken answer never carries a backtick (verbalStreamFilter drops them on the pipeline path); Live's text reached",
  '    // the screen and the reader with them (2026-11-21 RE18; 8 of ~400 Live answers since 10-08).',
  "    const out = raw.replace(/`/g, '');",
  '    if (!out) return;',
].join('\n');
if (s.includes('fix-1121: a spoken answer')) { console.log('REFUSED: already patched'); process.exit(2); }
if (s.includes('\r\n')) { console.log('REFUSED: CRLF file, anchor is LF'); process.exit(2); }
if (s.split(OLD).length !== 2) { console.log('REFUSED: anchor count', s.split(OLD).length - 1); process.exit(2); }
fs.writeFileSync(F, s.replace(OLD, NEW));
console.log('fix applied');
