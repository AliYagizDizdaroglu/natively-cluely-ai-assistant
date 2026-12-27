// interviewerLinesBefore (app) vs the replay's interviewerLines derivation (gate-report-turn.mjs:128-132, applied
// to the block text directly, since splitUser only cuts the user prompt to the transcript block). Counts only.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = await import(pathToFileURL(path.join(HERE, process.env.EQ_APP || 'app-eq.mjs')).href);
const INTERVIEWER_LINE = /^\[INTERVIEWER\]:\s*(.*)$/;
const replay = (block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const all = lines.map((l) => INTERVIEWER_LINE.exec(l)?.[1]).filter(Boolean);
    return all.slice(0, -1);
};
let s = 12345; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const parts = ['[INTERVIEWER]: ', '[INTERVIEWER]:', '[ME]: ', '[ASSISTANT]: ', '  [INTERVIEWER]:  ', '[interviewer]: ', 'question?', ' ', '\t', '\r', ' ', 'x', '0', 'shard it', '\n', '\n', '\n'];
let n = 0, d = 0;
for (let i = 0; i < 50000; i++) {
    const t = Array.from({ length: Math.floor(rnd() * 25) }, () => pick(parts)).join('');
    n++; if (JSON.stringify(APP.interviewerLinesBefore(t)) !== JSON.stringify(replay(t))) d++;
}
console.log(`interviewerLinesBefore cases ${n}, diffs ${d}`);
