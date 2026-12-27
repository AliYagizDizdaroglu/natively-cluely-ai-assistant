// q4-1212 step 7 (lab, throwaway): does an early 1-token read make Qwen4's real request start fast on llama.cpp (cache_prompt)?
// Spawns llama-server on the LAB port 8091 with the app's exact args, replays F3's captured prompts. Prints numbers only, never text.
import fs from 'fs'; import { spawn } from 'child_process';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const EXE = 'C:/Users/sotka/natively-models/llama.cpp/b13016/llama-server.exe';
const MODEL = 'C:/Users/sotka/natively-models/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf';
const PORT = 8091, URL = `http://127.0.0.1:${PORT}`;
const SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, cache_prompt: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' } };
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = ['RE02', 'RH03', 'RE05', 'RH08', 'RE09', 'RH12', 'RE14'].filter((k) => P[k]);   // prev = ids[i-1]
const srv = spawn(EXE, ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT)], { windowsHide: true, stdio: 'ignore' });
const kill = () => { try { srv.kill(); } catch {} };
process.on('exit', kill);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function req(id, maxTokens) {
    const t0 = Date.now();
    const r = await fetch(`${URL}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...SAMPLING, max_tokens: maxTokens, messages: [{ role: 'system', content: P[id].system }, { role: 'user', content: P[id].user }] }) });
    const j = await r.json(); const ms = Date.now() - t0;
    if (!r.ok || !j.timings) throw new Error(`HTTP ${r.status} no timings`);
    return { ms, pn: j.timings.prompt_n, pms: Math.round(j.timings.prompt_ms), cached: j.timings.cache_n ?? null };
}
try {
    const t0 = Date.now();
    for (;;) { try { const h = await fetch(`${URL}/health`); if (h.ok) break; } catch {} if (Date.now() - t0 > 240000) throw new Error('no health in 240 s'); await sleep(500); }
    console.log(`ready ${Date.now() - t0} ms`);
    await req(ids[0], 1); // warm
    const cold = [], early = [];
    for (let i = 1; i < ids.length; i++) {
        await req(ids[i - 1], 1);                  // cache holds the previous question, as in the app
        const c = await req(ids[i], 2); cold.push(c);
        await req(ids[i - 1], 1);
        const e1 = await req(ids[i], 1);           // the early read at hedge start
        await sleep(3000);
        const e = await req(ids[i], 2); early.push(e);
        console.log(`${ids[i]} BEFORE ${c.ms} ms (prompt_n ${c.pn}, ${c.pms} ms) | early read ${e1.ms} ms | AFTER ${e.ms} ms (prompt_n ${e.pn}, ${e.pms} ms)`);
    }
    const med = (a) => { const s = a.map((x) => x.ms).sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    console.log(`MEDIAN first-token proxy: BEFORE ${med(cold)} ms, AFTER ${med(early)} ms (n ${cold.length})`);
} catch (e) { console.log('ERROR', e.message); } finally { kill(); await sleep(1500); }
