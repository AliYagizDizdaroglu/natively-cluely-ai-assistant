// Copies the gitignored audio/cue assets MAIN has and the WT lacks (readdirSync + copyFileSync: cpSync exits 127 on a Masa* path).
// Never overwrites, never touches MAIN. Run: node copy-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const WTNAME = process.argv[2] ?? 'wt-llama'; // G2 (2026-12-13): optional argument, e.g. wt-guard
if (!/^wt-[a-z0-9-]+$/.test(WTNAME)) { console.error('worktree name must look like wt-llama'); process.exit(2); }
const WT = `C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/${WTNAME}/electron/test/golden`;
let copied = 0, already = 0, missing = 0;
const copyFile = (rel) => {
    const s = path.join(MAIN, rel), d = path.join(WT, rel);
    if (!fs.existsSync(s)) { console.log('MISSING IN MAIN', rel); missing++; return; }
    if (fs.existsSync(d)) { already++; return; }
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(s, d);
    copied++;
    console.log('copied', rel, fs.statSync(d).size);
};
for (const f of ['live40.wav', 'probe-continuous.wav']) copyFile(f);
for (const dir of ['live40-tts-local', 'interview60.cues']) {
    for (const e of fs.readdirSync(path.join(MAIN, dir), { withFileTypes: true })) if (e.isFile()) copyFile(`${dir}/${e.name}`);
}
console.log(`copied=${copied} already=${already} missing=${missing}`);
process.exit(missing ? 1 : 0);
