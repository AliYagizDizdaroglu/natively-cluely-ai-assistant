// q4-1214 A7 (lab, throwaway): does Qwen4 still follow the cue rule when it sits at the head of the USER part instead of inside the system part?
// For every F3 prompt whose system part carries the cue block: 2 samples per layout (orig | cueuser), full answers (max 700 tokens).
// Counts format only, never prints text: cue block first, cue lines, __CUES__ count (>1 or not at head = leak), __MORE__, prose words, empty.
import fs from 'fs'; import { spawn } from 'child_process';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const EXE = 'C:/Users/sotka/natively-models/llama.cpp/b13016/llama-server.exe';
const MODEL = 'C:/Users/sotka/natively-models/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/phaseA/out';
const PORT = 8091, URL = `http://127.0.0.1:${PORT}`, SAMPLES = 2;
const SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, cache_prompt: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' } };
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const all = Object.keys(P).filter((k) => typeof P[k]?.system === 'string' && typeof P[k]?.user === 'string');
const BLOCK_PREFIX = 'Before the spoken answer'; // not used for matching text output; split is structural below
// Structural split: pair every long system with a short one it equals after removing one contiguous block.
const sys = [...new Set(all.map((k) => P[k].system))];
const split = (L) => { for (const S of sys) { const k = L.length - S.length; if (k <= 0) continue; let d = 0; while (L[d] === S[d]) d++;
    if (L.slice(0, d) + L.slice(d + k) === S) return [S, L.slice(d, d + k)]; } return null; };
const items = all.map((id) => ({ id, s: split(P[id].system) })).filter((x) => x.s);
console.log(`prompts ${all.length} | with a cue block ${items.length} | distinct systems ${sys.length}`);
if (!items.length) { console.error('REFUSED: no splittable cue prompts'); process.exit(2); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(EXE, ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT)], { windowsHide: true, stdio: 'ignore' });
const kill = () => { try { srv.kill(); } catch {} }; process.on('exit', kill);
const measure = (t) => { const s = t.trimStart(); const lines = s.split('\n');
    const head = s.startsWith('__CUES__'); let cueLines = 0, i = head ? 1 : 0;
    if (head) while (i < lines.length && /^\s*\d+\|/.test(lines[i])) { cueLines++; i++; }
    const cuesCount = (s.match(/__CUES__/g) || []).length, more = (s.match(/__MORE__/g) || []).length;
    const prose = lines.slice(i).join(' ').replace(/__\w+__/g, ' ');
    return { empty: !s.length, head, cueLines, leak: cuesCount > (head ? 1 : 0) ? 1 : 0, more, words: prose.split(/\s+/).filter(Boolean).length }; };
const res = { items: items.length, rows: [] };
try {
    const t0 = Date.now();
    for (;;) { try { if ((await fetch(`${URL}/health`)).ok) break; } catch {} if (Date.now() - t0 > 240000) throw new Error('no health'); await sleep(500); }
    for (const { id, s: [S, B] } of items) for (const layout of ['orig', 'cueuser']) for (let n = 0; n < SAMPLES; n++) {
        const messages = layout === 'orig' ? [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }]
            : [{ role: 'system', content: S }, { role: 'user', content: `${B}\n\n${P[id].user}` }];
        const r = await fetch(`${URL}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...SAMPLING, max_tokens: 700, messages }) });
        const j = await r.json(); if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const m = measure(j.choices?.[0]?.message?.content ?? ''); res.rows.push({ id, layout, n, ...m });
        console.log(`${id} ${layout}#${n} head ${m.head ? 1 : 0} cues ${m.cueLines} leak ${m.leak} more ${m.more} words ${m.words}${m.empty ? ' EMPTY' : ''}`);
    }
    for (const layout of ['orig', 'cueuser']) { const r = res.rows.filter((x) => x.layout === layout); const sum = (f) => r.reduce((a, x) => a + f(x), 0);
        const w = r.map((x) => x.words).sort((a, b) => a - b);
        res[layout] = { n: r.length, head: sum((x) => +x.head), cueLines: sum((x) => x.cueLines), leak: sum((x) => x.leak), more: sum((x) => x.more), empty: sum((x) => +x.empty), wordsMedian: w[Math.floor(w.length / 2)] };
        console.log(`SUM ${layout}: n ${r.length} | cue block first ${res[layout].head} | cue lines ${res[layout].cueLines} | leaks ${res[layout].leak} | __MORE__ ${res[layout].more} | empty ${res[layout].empty} | words p50 ${res[layout].wordsMedian}`); }
} catch (e) { res.error = e.message; console.log('ERROR', e.message); }
finally { kill(); await sleep(1500); fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(`${OUT}/A7-cue-format.json`, JSON.stringify(res, null, 2)); }
