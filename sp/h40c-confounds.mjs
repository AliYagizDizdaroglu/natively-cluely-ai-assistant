// Throwaway (2026-09-26): the two confounds PREREGISTER-h40b names, for both hours, read-only.
// Live-ear share = in-app answers whose pass-record label names the Live ear, and prompts that
// carry the Live listener's rendering of the question; plus the Heard line (reconnects, lost).
// Also: follow-up prompts that name the parent question (they never should if the diagnosis holds).
import fs from 'node:fs';

const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const HOURS = ['2026-09-24T08-20-12-h40a', '2026-09-26T11-39-51-h40b', '2026-09-29T11-42-00-h40c'];
const LIVE_BLOCK = 'THE LIVE LISTENER HEARD';

for (const h of HOURS) {
    const rec = fs.readFileSync(`${G}/passes/${h}.md`, 'utf8');
    const heard = rec.split('\n').find((l) => l.startsWith('- Heard')) ?? '(no Heard line)';
    const labels = {};
    for (const m of rec.matchAll(/^\*\*In-app answer \d+\*\* — ([a-z]+)/gm)) labels[m[1]] = (labels[m[1]] ?? 0) + 1;
    const p = JSON.parse(fs.readFileSync(`${G}/interview60.runs/${h}/interview60.prompts.json`, 'utf8'));
    const ids = Object.keys(p);
    const withLive = ids.filter((i) => String(p[i].user).includes(LIVE_BLOCK));
    const fu = ids.filter((i) => /F\d?$/.test(i));
    const fuLive = fu.filter((i) => withLive.includes(i));
    console.log(`== ${h}`);
    console.log(heard.slice(0, 260));
    console.log(`in-app answer sources: ${JSON.stringify(labels)}`);
    console.log(`prompts with a Live listener block: ${withLive.length}/${ids.length}; follow-ups ${fuLive.length}/${fu.length} (${fuLive.join(',')})`);
    // How many interviewer turns does each prompt carry? 1 = only the question being answered.
    const turns = {};
    for (const i of ids) { const n = (String(p[i].user).match(/\[INTERVIEWER\]:/g) ?? []).length; turns[n] = (turns[n] ?? 0) + 1; }
    const prevLen = ids.map((i) => (String(p[i].user).match(/PREVIOUS RESPONSES[^\n]*\n1\. "([^\n]*)"/) ?? [])[1]?.length ?? 0);
    console.log(`[INTERVIEWER]: lines per prompt -> count of prompts: ${JSON.stringify(turns)}; previous-answer preview length max ${Math.max(...prevLen)} chars`);
    const one = ids.filter((i) => (String(p[i].user).match(/\[INTERVIEWER\]:/g) ?? []).length === 1);
    console.log(`prompts carrying only their own interviewer line: ${one.map((i) => `${i}${withLive.includes(i) ? '+live' : ''}`).join(' ')}`);
}
