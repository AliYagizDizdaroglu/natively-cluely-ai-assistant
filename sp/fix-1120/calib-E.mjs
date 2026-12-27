import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a7244e9818907755d';
const rel = 'electron/test/golden/interview60.judge.mjs';
const oldM = await import(pathToFileURL(`${MAIN}/${rel}`).href);
const newM = await import(pathToFileURL(`${WT}/${rel}`).href);
const runs = `${MAIN}/electron/test/golden/interview60.runs`;
const sha = (t) => (t == null ? 'null' : crypto.createHash('sha256').update(t).digest('hex').slice(0, 8));
let rel_stop = 0;
for (const name of fs.readdirSync(runs).sort()) {
    const dir = path.join(runs, name);
    const lp = path.join(dir, 'natively_debug.log'), tp = path.join(dir, 'interview60.timeline.json');
    if (!fs.existsSync(lp) || !fs.existsSync(tp)) continue;
    const log = fs.readFileSync(lp, 'utf8'), tl = JSON.parse(fs.readFileSync(tp, 'utf8'));
    const rl = (log.match(/answer queue: release reason=(stall|no-first-token)/g) ?? []).length;
    rel_stop += rl;
    const waits = (log.match(/answer queue: wait turn=/g) ?? []).length;
    const o = oldM.pairAnswers(log, tl), n = newM.pairAnswers(log, tl);
    console.log(`RUN ${name} pairs old=${o.length} new=${n.length} waitLines=${waits} releaseLines=${rl}`);
    if (o.length !== n.length) { console.log('  PAIR COUNT DIFFERS'); continue; }
    o.forEach((p, i) => {
        const q = n[i];
        if (p.answer !== q.answer || p.id !== q.id) console.log(`  ${p.id}${p.id !== q.id ? '->' + q.id : ''} @${p.dispatchedAt}: ${sha(p.answer)} -> ${sha(q.answer)}`);
    });
    const pj = path.join(dir, 'interview60.judge.pairs.inapp-corrected.json');
    if (fs.existsSync(pj)) {
        const arr = JSON.parse(fs.readFileSync(pj, 'utf8'));
        const list = Array.isArray(arr) ? arr : (arr.pairs ?? Object.values(arr));
        for (const id of ['RH20', 'RE19']) {
            const c = list.filter((x) => x.id === id).map((x) => sha(x.answer)).join(',');
            const nw = n.filter((x) => x.id === id).map((x) => sha(x.answer)).join(',');
            console.log(`  corrected ${id}: ${c} | new ${nw}`);
        }
    }
}
console.log(`TOTAL release(stall|no-first-token) lines: ${rel_stop}`);
