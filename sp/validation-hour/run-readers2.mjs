// The fact-check's U1-U4: re-runs the registered instruments whose output was not on file (2c's verdict lines,
// the grader pin by h40d-grader-models.mjs, 3e by mains-band.mjs) and saves each; then R33's roster-word cover in
// its captured prompt's INTERVIEWER lines (numbers only).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const VH = path.dirname(fileURLToPath(import.meta.url));
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const RUN = `${G}/interview60.runs/2026-10-02T11-39-41-h40d`;
const SESSION = '9c5886c7-cdbd-48af-b8bc-e9275012ec64';
const agents = {
    probe: 'a1a8e48677cb27f51', inapp: 'a68f0617659093394', 'captured-high': 'a4cb2b715aeca98ca', 'captured-high-r2': 'a1927dd9144f4a275',
    'captured-high-r3': 'a964fbf85f94f245e', 'captured-no-cues-high': 'a904fd17a526c461b', 'captured-no-cues-high-r2': 'a0b15e352a53a8841',
    'captured-no-cues-high-r3': 'a01d13ea96c03f1a6', 'captured-low': 'a1359b9c95562d880', 'captured-low-r2': 'abe5f826f507156d8',
    'captured-low-r3': 'ab9e09f7f78e7ecae', high: 'a341c5e3185bd688e', low: 'a805cc8edc9deeec5',
    'flash38-A': 'adfb5d82a67eec6ab', 'flash38-B': 'a4ee7f356c72c2d39',
};
const jobs = [
    ['h40d-2c.full.out.txt', [`${VH}/h40d-thoughts-noise.mjs`, RUN]],
    ['h40d-grader-models.out.txt', [`${VH}/h40d-grader-models.mjs`, '--session', SESSION, ...Object.entries(agents).map(([k, v]) => `${k}=${v}`)]],
    ['h40d-mains-band.out.txt', [`${VH}/review-scratch/mains-band.mjs`, RUN]],
];
for (const [out, args] of jobs) {
    const r = spawnSync(process.execPath, args, { cwd: VH, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    fs.writeFileSync(path.join(VH, out), `${r.stdout ?? ''}${r.stderr ?? ''}\n[exit ${r.status}]\n`);
    console.log(`${out}: exit ${r.status}`);
}
const ho = (await import(pathToFileURL(`${G}/holdout40.questions.mjs`).href)).HOLDOUT40;
const q = ho.find((x) => x.id === 'R33').q;
const u = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8')).R33.user;
const iv = u.slice(u.indexOf('INTERVIEWER JUST SAID:')).split('\n').filter((l) => /^\[INTERVIEWER\]/.test(l));
const toks = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const H = new Set(toks(iv.join(' '))), Q = toks(q);
const line = `R33: roster words ${Q.length}, present in the prompt's ${iv.length} INTERVIEWER lines: ${Q.filter((w) => H.has(w)).length}`;
fs.writeFileSync(path.join(VH, 'h40d-R33-cover.out.txt'), line + '\n');
console.log(line);
