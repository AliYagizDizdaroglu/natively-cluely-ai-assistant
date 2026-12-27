// Throwaway, read-only: print the captured in-app prompt (user part; system part's length only) for
// the given h40c ids, to read how PREVIOUS RESPONSES and the interviewer lines are ordered.
import fs from 'node:fs';
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs/2026-09-29T11-42-00-h40c';
const p = JSON.parse(fs.readFileSync(`${R}/interview60.prompts.json`, 'utf8'));
for (const id of process.argv.slice(2)) {
    const e = p[id];
    console.log(`\n######## ${id}  fields: ${Object.keys(e).join(', ')}  system chars: ${String(e.system ?? '').length}`);
    const u = String(e.user ?? '');
    const from = process.env.TAIL ? u.indexOf('PREVIOUS RESPONSES') : 0;
    console.log(from > 0 ? u.slice(from) : u);
}
