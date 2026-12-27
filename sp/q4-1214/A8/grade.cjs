// A8 grading (lab, throwaway). node grade.cjs prep | node grade.cjs run <calib|b1|b2|b3>
// Blind: anonymous ids (Z###), shuffled with a seeded RNG, layout mapping in map.json (never given to graders).
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const A8 = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/A8';
const RUN = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\.claude\\worktrees\\whole-turn\\.claude\\wt-llama\\electron\\test\\golden\\interview60.runs\\2026-12-13T13-59-30-f3-drill';
const GP = 'C:\\Users\\sotka\\OneDrive\\Masaüstü\\natively-cluely-ai-assistant\\electron\\test\\golden\\interview60.grader-prompt.md';
const WRAP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/claude-grader.cjs';
const rule = (p) => p.replace(/\\/g, '/').replace(/^C:/, '//c');
const win = (p) => p.replace(/\//g, '\\');
fs.mkdirSync(`${A8}/batches`, { recursive: true }); fs.mkdirSync(`${A8}/verdicts`, { recursive: true }); fs.mkdirSync(`${A8}/grading`, { recursive: true });
const mode = process.argv[2];
if (mode === 'prep') {
    const base = JSON.parse(fs.readFileSync(`${RUN}\\interview60.judge.pairs.json`, 'utf8'));
    const Q = {}, ANS = {}; for (const it of base.items) if (!(it.key in Q)) { Q[it.key] = it.question; ANS[it.key] = it.answer; }
    // Spoken text only: drop the leading __CUES__ block (marker + numbered cue lines) and any __MORE__ marker line, as the app does before the answer is spoken.
    const clean = (t) => { const lines = t.replace(/\r/g, '').split('\n'); let i = 0;
        while (i < lines.length && !lines[i].trim()) i++;
        if (i < lines.length && lines[i].trim() === '__CUES__') { i++; while (i < lines.length && /^\s*\d+\|/.test(lines[i])) i++; }
        const rest = lines.slice(i); const m = rest.findIndex((l) => /__MORE__/.test(l)); return (m < 0 ? rest : rest.slice(0, m)).join('\n').trim(); };
    const ans = JSON.parse(fs.readFileSync(`${A8}/answers.json`, 'utf8'));
    let seed = 20261214; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    const rows = Object.keys(ans).map((k) => { const [id, layout, n] = k.split('/'); return { id, layout, n: +n, raw: ans[k], answer: clean(ans[k]) }; });
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    const map = {}, items = rows.map((r, i) => { const key = `Z${String(i + 1).padStart(3, '0')}`; map[key] = { id: r.id, layout: r.layout, n: r.n, emptyAfterClean: !r.answer, rawEmpty: !r.raw.trim() }; return { key, question: Q[r.id], answer: r.answer }; });
    fs.writeFileSync(`${A8}/map.json`, JSON.stringify(map, null, 1));
    const mk = (its) => ({ model: base.model, rubric: base.rubric, items: its });
    const B = Math.ceil(items.length / 3);
    for (let b = 0; b < 3; b++) fs.writeFileSync(`${A8}/batches/b${b + 1}.json`, JSON.stringify(mk(items.slice(b * B, (b + 1) * B)), null, 1));
    fs.writeFileSync(`${A8}/batches/calib.json`, JSON.stringify(mk([
        { key: 'C1', question: Q.RE01, answer: '' }, { key: 'C2', question: Q.RE02, answer: ANS.RE02 }, { key: 'C3', question: Q.RE03, answer: ANS.RE01 }]), null, 1));
    console.log('items', items.length, 'batch size', B, 'emptyAfterClean', Object.values(map).filter((m) => m.emptyAfterClean).length, 'rawEmpty', Object.values(map).filter((m) => m.rawEmpty).length);
} else if (mode === 'run') {
    const arm = process.argv[3];
    const PAIRS = win(`${A8}/batches/${arm}.json`), VERD = win(`${A8}/verdicts/verdicts.${arm}.json`);
    if (fs.existsSync(VERD)) { console.log(arm, 'verdicts exist, skipped'); process.exit(0); }
    const cwd = path.join(A8, 'grading', `${arm}-a1`); fs.mkdirSync(cwd, { recursive: true });
    const PROMPT = `You are grading one arm of an interview-answer flight, using a frozen grading instrument.

FIRST, read this file IN FULL: ${GP}

It is a frozen instrument. Follow everything after the \`---\` line in that file VERBATIM. Do not paraphrase it, do not add or drop strictness language, do not "improve" it for this run, and do not apply any rubric of your own. Its wording is the measurement.

Substitute these two values wherever the file says \`<PAIRS_FILE>\` and \`<VERDICTS_FILE>\`:

<PAIRS_FILE> = ${PAIRS}
<VERDICTS_FILE> = ${VERD}

Constraints: do NOT dispatch subagents of any kind. Do not read other flight files, do not read any other arm's pairs or verdicts, and do not compare against any other arm — grading must be independent. Never print, read or copy an API key or any .env file. Do not modify anything in the run folder.

When finished, reply with ONLY: the tag \`${arm}\`, the number of items graded, and the count of each verdict class you assigned.`;
    const args = [WRAP, '-p', PROMPT, '--model', 'claude-opus-5-5', '--output-format', 'json', '--permission-mode', 'dontAsk', '--tools', 'Read,Write,Edit', '--strict-mcp-config', '--setting-sources', 'project,local',
        '--allowed-tools', `Read(${rule(GP)})`, `Read(${rule(PAIRS)})`, `Edit(${rule(VERD)})`, `Write(${rule(VERD)})`];
    const t0 = Date.now();
    const r = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 45 * 60000 });
    fs.writeFileSync(`${A8}/grading/${arm}.result.json`, r.stdout || ''); fs.writeFileSync(`${A8}/grading/${arm}.err.txt`, (r.stderr || '') + (r.error ? String(r.error) : ''));
    let ok = false, n = 0; try { const v = JSON.parse(fs.readFileSync(VERD, 'utf8')); const want = JSON.parse(fs.readFileSync(PAIRS, 'utf8')).items.map((i) => i.key); n = Object.keys(v).length; ok = want.every((k) => v[k] && [0, 1, 2].includes(v[k].correctness) && [0, 1, 2].includes(v[k].on_topic) && [0, 1, 2].includes(v[k].delivery)) && n === want.length; } catch (e) { /* invalid */ }
    console.log(`${arm} ${Math.round((Date.now() - t0) / 1000)} s exit ${r.status} verdicts ${fs.existsSync(VERD) ? 'WRITTEN' : 'MISSING'} valid-complete ${ok} n ${n}`);
}
