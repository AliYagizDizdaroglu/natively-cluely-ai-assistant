// Masked context of 40-hex strings in the A8 pass records + whether each is a git object / sha256 hash label.
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', D = path.join(MAIN, 'electron/test/golden/passes');
for (const f of fs.readdirSync(D).filter((x) => /^flight-eq-(A8-REV1-RECHECK|AMENDMENT-A8\.rev\d)\.md$/.test(x))) {
  const t = fs.readFileSync(path.join(D, f), 'utf8');
  for (const m of t.matchAll(/(.{0,50})\b([0-9a-f]{40})\b(.{0,25})/g)) {
    const isObj = spawnSync('git', ['cat-file', '-t', m[2]], { cwd: MAIN, encoding: 'utf8' }).stdout.trim() || 'not-a-git-object';
    console.log(f, '|', m[1].replace(/\s+/g, ' '), '<HEX40>', m[3].replace(/\s+/g, ' '), '|', isObj);
  }
}
