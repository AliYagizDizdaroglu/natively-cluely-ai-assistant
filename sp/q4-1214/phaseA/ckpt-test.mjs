// q4-1214 Phase A (lab, throwaway): does Qwen4 on llama.cpp reuse the shared prompt start when context checkpoints are saved inside the prompt?
// Usage: node ckpt-test.mjs <variant>   variants: base | cp512 | cp1024 | cp512-reorder | cp1024-reorder | best-early (set BEST=cp512|cp1024)
// Spawns llama-server on the LAB port 8091 with the app's exact args (+ checkpoint args per variant), replays F3's captured prompts
// in their captured order (as the app would see them). Prints and saves numbers only, never prompt or answer text.
import fs from 'fs'; import os from 'os'; import { spawn } from 'child_process';
const RUN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-llama/electron/test/golden/interview60.runs/2026-12-13T13-59-30-f3-drill';
const EXE = 'C:/Users/sotka/natively-models/llama.cpp/b13016/llama-server.exe';
const MODEL = 'C:/Users/sotka/natively-models/dl-1207gsq/Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf';
const OUT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1214/phaseA/out';
const PORT = 8091, URL = `http://127.0.0.1:${PORT}`;
const SAMPLING = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0, cache_prompt: true, chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' } };
const variant = process.argv[2];
const VARIANTS = { base: [], cp512: ['--checkpoint-min-step', '512'], cp1024: ['--checkpoint-min-step', '1024'] };
const early = variant === 'best-early';
const reorder = /-reorder$/.test(variant ?? '');
const cueuser = /-cueuser$/.test(variant ?? '');
const cpKey = early ? process.env.BEST : variant?.replace(/-(reorder|cueuser)$/, '');
if (!(cpKey in VARIANTS)) { console.error(`REFUSED: unknown variant "${variant}" (BEST=${process.env.BEST ?? 'unset'})`); process.exit(2); }
const P = JSON.parse(fs.readFileSync(`${RUN}/interview60.prompts.json`, 'utf8'));
const ids = Object.keys(P).filter((k) => typeof P[k]?.system === 'string' && typeof P[k]?.user === 'string').slice(0, 13); // 12 consecutive pairs
if (ids.length < 13) { console.error(`REFUSED: only ${ids.length} usable prompts`); process.exit(2); }
// Lab-only reorder: the user part changes ~20 chars in (2026-12-14 check, 22 of 22 pairs). Move its first line to the end.
// Lab-only A6: move the cue-rule block (system long minus system short) to the head of the user part. Refuses unless exact.
const lens = [...new Set(ids.map((k) => P[k].system.length))].sort((a, b) => a - b);
const SHORT = ids.map((k) => P[k].system).find((x) => x.length === lens[0]);
const cueSplit = (sys) => { if (sys === SHORT) return [sys, ""]; const k = sys.length - SHORT.length; let d = 0; while (sys[d] === SHORT[d]) d++;
  if (k <= 0 || sys.slice(0, d) + sys.slice(d + k) !== SHORT) { console.error("REFUSED: cue block not a clean insert"); process.exit(2); } return [SHORT, sys.slice(d, d + k)]; };
const sysOf = (id) => (cueuser ? cueSplit(P[id].system)[0] : P[id].system);
const cueOf = (id) => (cueuser ? cueSplit(P[id].system)[1] : "");
const userOf = (id) => { if (cueuser && cueOf(id)) return cueOf(id) + '\n\n' + userOf0(id); return userOf0(id); };
const userOf0 = (id) => { const u = P[id].user; if (!reorder) return u; const i = u.indexOf('\n'); return i < 0 ? u : `${u.slice(i + 1)}\n${u.slice(0, i)}`; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ramMin = os.freemem(); const ramStart = ramMin;
const sampler = setInterval(() => { ramMin = Math.min(ramMin, os.freemem()); }, 250);
const args = ['-m', MODEL, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja', '-lm', 'none', '--port', String(PORT), ...VARIANTS[cpKey]];
const srv = spawn(EXE, args, { windowsHide: true, stdio: 'ignore' });
const kill = () => { try { srv.kill(); } catch {} };
process.on('exit', kill);
async function req(id, maxTokens) {
    const t0 = Date.now();
    const r = await fetch(`${URL}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...SAMPLING, max_tokens: maxTokens, messages: [{ role: 'system', content: sysOf(id) }, { role: 'user', content: userOf(id) }] }) });
    const j = await r.json(); const ms = Date.now() - t0;
    if (!r.ok || !j.timings) throw new Error(`HTTP ${r.status} no timings`);
    return { ms, pn: j.timings.prompt_n, pms: Math.round(j.timings.prompt_ms), cached: j.timings.cache_n ?? null,
        outTok: j.usage?.completion_tokens ?? null, outChars: (j.choices?.[0]?.message?.content ?? '').length };
}
const med = (xs) => { const s = [...xs].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const res = { variant, cpKey, reorder, early, args: VARIANTS[cpKey], pairs: [], empties: [] };
try {
    const t0 = Date.now();
    for (;;) { try { const h = await fetch(`${URL}/health`); if (h.ok) break; } catch {} if (Date.now() - t0 > 240000) throw new Error('no health in 240 s'); await sleep(500); }
    res.readyMs = Date.now() - t0;
    await req(ids[0], 1); // warm-up
    for (let i = 1; i < ids.length; i++) {
        await req(ids[i - 1], 48);                     // the previous question answered: cache holds its prompt + an answer, as in the app
        if (early) { await req(ids[i], 1); await sleep(3000); } // early read at hedge start
        const m = await req(ids[i], 2);
        res.pairs.push({ id: ids[i], ...m });
        console.log(`${ids[i]} ${m.ms} ms | prompt_n ${m.pn} | prompt ${m.pms} ms | cache_n ${m.cached}`);
    }
    for (const id of ids.slice(1, 4)) { const e = await req(id, 128); res.empties.push({ id, outTok: e.outTok, outChars: e.outChars }); }
    res.medianMs = med(res.pairs.map((p) => p.ms)); res.medianPromptN = med(res.pairs.map((p) => p.pn));
    res.ramStartGB = +(ramStart / 2 ** 30).toFixed(2); res.ramMinGB = +(ramMin / 2 ** 30).toFixed(2);
    res.empty = res.empties.filter((e) => !e.outChars).length;
    console.log(`MEDIAN ${res.medianMs} ms, prompt_n ${res.medianPromptN} (n ${res.pairs.length}) | free RAM ${res.ramStartGB} -> min ${res.ramMinGB} GB | empty ${res.empty}/3`);
} catch (e) { res.error = e.message; console.log('ERROR', e.message); }
finally {
    clearInterval(sampler); kill(); await sleep(1500);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(`${OUT}/${variant}${early ? '-' + process.env.BEST : ''}.json`, JSON.stringify(res, null, 2));
}
