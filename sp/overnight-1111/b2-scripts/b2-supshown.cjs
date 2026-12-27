// For each recorded turn supersede: ms since the head dispatch, and whether a first token (hedge won-by / stall-race / Live shown) was out before it.
const fs = require('fs'); const path = require('path');
const [dir] = process.argv.slice(2);
const L = fs.readFileSync(path.join(dir, 'natively_debug.log'), 'utf8').split(/\r?\n/);
let lastHead = null; const firstTok = []; const rows = [];
const routerShown = [];
for (const l of L) {
  const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]);
  if (/\[Main\] dispatch: answer /.test(l)) lastHead = at;
  if (/verbal hedge: won by|\(fallback\)|stall race: .*first token/.test(l)) firstTok.push(at);
  let r;
  if ((r = /\[Router\] turn=\d+ .*live_first_ms=(\d+) .*shown=live .*q_at=(\d+)/.exec(l))) routerShown.push(Number(r[2]) + Number(r[1]));
  if (/\[Main\] dispatch: supersede /.test(l)) {
    const gap = lastHead === null ? null : at - lastHead;
    const tokBefore = firstTok.some((t) => t > lastHead && t < at);
    const liveBefore = routerShown.some((t) => t > lastHead && t < at);
    rows.push(`+${gap}ms${tokBefore ? ' pipe-shown' : ''}${liveBefore ? ' live-shown' : ''}`);
    lastHead = at;
  }
}
console.log(`supersedes ${rows.length}: ${rows.join(' | ')}`);
