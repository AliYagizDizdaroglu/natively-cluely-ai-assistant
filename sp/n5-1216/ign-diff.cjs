// Lists gitignored files present in wt-integrate but absent in wt-n5 (skips node_modules, dist, runs, logs, cargo target). Read-only.
const fs = require('fs'), path = require('path');
const W = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude';
const SKIP = /^(node_modules|dist|dist-electron|release|\.git|target)$|interview60\.runs|\.log(\.\d+)?$/;
const walk = (root, rel = '', out = []) => {
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    if (SKIP.test(e.name)) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(root, r, out); else out.push(r);
  }
  return out;
};
const a = walk(`${W}/wt-integrate`), b = new Set(walk(`${W}/wt-n5`));
const only = a.filter((f) => !b.has(f));
console.log(only.length, 'files only in wt-integrate'); for (const f of only.slice(0, 60)) console.log(' ', f);
