// Lengths only: for the captured prompts of the 11-25 06:15 flight in dispatch order, how many leading characters does each prompt share
// with the previous one (system+user concatenated as sent)? And where is the first difference (as a share of the prompt)? No text printed.
import fs from 'fs';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-11-25T03-37-44-b1-final';
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(P); const rows = [];
for (let i = 1; i < ids.length; i++) {
    const a = P[ids[i - 1]].system + '\n' + P[ids[i - 1]].user, b = P[ids[i]].system + '\n' + P[ids[i]].user;
    let k = 0; while (k < a.length && k < b.length && a[k] === b[k]) k++;
    rows.push({ shared: k, len: b.length, share: k / b.length, sysLen: P[ids[i]].system.length, inSystem: k < P[ids[i]].system.length });
}
const s = rows.map((r) => r.share).sort((x, y) => x - y);
console.log('pairs', rows.length, '| shared-prefix share p10', s[Math.floor(s.length * .1)].toFixed(2), 'p50', s[Math.floor(s.length * .5)].toFixed(2), 'p90', s[Math.floor(s.length * .9)].toFixed(2));
console.log('prompt chars p50', rows.map((r) => r.len).sort((x, y) => x - y)[rows.length >> 1], '| system chars p50', rows.map((r) => r.sysLen).sort((x, y) => x - y)[rows.length >> 1], '| first difference inside the system part:', rows.filter((r) => r.inSystem).length, 'of', rows.length);
console.log('shared chars p50', rows.map((r) => r.shared).sort((x, y) => x - y)[rows.length >> 1]);
