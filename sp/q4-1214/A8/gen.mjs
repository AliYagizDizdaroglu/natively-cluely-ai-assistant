// A8 (lab, throwaway): ORIG vs MOVED cue layout, 3 samples/item, full answers. Prints ids/counts only.
import fs from 'fs'; import { spawn } from 'child_process';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const EXE = 'C:/Users/sotka/natively-models/llama.cpp/b13016/llama-server.exe';
const MODEL = 'C:/Users/sotka/natively-models/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/A8';
const PORT = 8091, URL = `http://127.0.0.1:${PORT}`, SAMPLES = 3;
const SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, cache_prompt: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' } };
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const all = Object.keys(P).filter((k) => typeof P[k]?.system === 'string' && typeof P[k]?.user === 'string');
const sys = [...new Set(all.map((k) => P[k].system))];
const split = (L) => { for (const S of sys) { const k = L.length - S.length; if (k <= 0) continue; let d = 0; while (L[d] === S[d]) d++;
    if (L.slice(0, d) + L.slice(d + k) === S) return [S, L.slice(d, d + k)]; } return null; };
const items = all.map((id) => ({ id, s: split(P[id].system) })).filter((x) => x.s);
console.log(`prompts ${all.length} | cue items ${items.length} | EF01 ${items.some(x=>x.id==='EF01')} EF03 ${items.some(x=>x.id==='EF03')} RH19 ${items.some(x=>x.id==='RH19')}`);
fs.writeFileSync(`${OUT}/items.json`, JSON.stringify(items.map(x=>x.id)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(EXE, ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT)], { windowsHide: true, stdio: 'ignore' });
const kill = () => { try { srv.kill(); } catch {} }; process.on('exit', kill);
const ans = fs.existsSync(`${OUT}/answers.json`) ? JSON.parse(fs.readFileSync(`${OUT}/answers.json`, 'utf8')) : {};
try {
    const t0 = Date.now();
    for (;;) { try { if ((await fetch(`${URL}/health`)).ok) break; } catch {} if (Date.now() - t0 > 240000) throw new Error('no health'); await sleep(500); }
    for (const { id, s: [S, B] } of items) for (let n = 0; n < SAMPLES; n++) for (const layout of ['ORIG', 'MOVED']) {
        const key = `${id}/${layout}/${n}`; if (key in ans) continue;
        const messages = layout === 'ORIG' ? [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }]
            : [{ role: 'system', content: S }, { role: 'user', content: `${B}\n\n${P[id].user}` }];
        const r = await fetch(`${URL}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...SAMPLING, max_tokens: 700, messages }) });
        const j = await r.json(); if (!r.ok) throw new Error(`HTTP ${r.status}`);
        ans[key] = j.choices?.[0]?.message?.content ?? '';
        fs.writeFileSync(`${OUT}/answers.json`, JSON.stringify(ans));
    }
    console.log('done', Object.keys(ans).length, 'empty', Object.values(ans).filter(a=>!a.trim()).length);
} catch (e) { console.log('ERROR', e.message); }
finally { kill(); await sleep(1500); }
