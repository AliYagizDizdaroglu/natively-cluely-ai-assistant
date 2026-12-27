// check-probe.mjs --latest <outRoot> | <dir>: PASS/FAIL per PLAN section 6 row P1-P6. Exit 0 only when all pass. Numbers and model names only.
import fs from 'node:fs';
import path from 'node:path';
const a = process.argv.slice(2), dir = a[0] === '--latest' ? fs.readFileSync(path.join(a[1], 'LATEST-SMOKE.txt'), 'utf8').trim() : a[0];
const rd = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
const F = JSON.parse(rd('facts.json') || '{}'), A = rd('runA.debug.log'), B = rd('runB.debug.log'), ra = F.runs?.A ?? {}, rb = F.runs?.B ?? {};
const one = (t, re) => t.split(/\r?\n/).find((l) => re.test(l))?.trim().slice(0, 230) ?? '(none)';
let ok = true; const row = (id, good, ev) => { ok &&= good; console.log(`${good ? 'PASS' : 'FAIL'} ${id}`); for (const e of ev) console.log(`     ${e}`); };
const legs = (t) => [...t.matchAll(/qwen leg: first token at (\d+)ms \(leg (\d+)ms\)/g)].map((m) => Number(m[2])), q = (v, f) => { const s = [...v].sort((x, y) => x - y); return s.length ? s[Math.ceil(f * s.length) - 1] : null; };
const n = (t, re) => (t.match(re) ?? []).length;
row('P1 default on, flag absent', F.flagInParentEnv === false && /local llama: on \(default\) model=\S*Q2_K_XL/.test(A), [`flag in env: ${F.flagInParentEnv}`, one(A, /\[Main\] local llama:/)]);
const rdy = Number(/local llama: ready (\d+)ms/.exec(A)?.[1]), wm = Number(/local llama: warm ok (\d+)ms/.exec(A)?.[1]);
row('P2 llama loads in the real setup', /local backup: llama/.test(A) && /meeting resources: commit/.test(A) && rdy + wm <= 60000 && ra.res?.vramFreeLow >= 500 && ra.res?.pctPeak < 95 && ra.pageAllocAfter === ra.pageAllocBefore, [one(A, /meeting resources:/), one(A, /local backup: /), one(A, /local backup resources:/), `ready ${rdy} + warm ${wm} ms (<=60000)`, `peak ${ra.res?.commitPeak} MB = ${ra.res?.pctPeak}% (<95), VRAM free low ${ra.res?.vramFreeLow} MiB (>=500), Available low ${ra.res?.availLow} MB`, `pagefile use ${ra.pageBefore} -> ${ra.pageAfter} MB, allocated ${ra.pageAllocBefore} -> ${ra.pageAllocAfter} MB`]);
const L = legs(A), won = n(A, /won by qwen-local/g), done = n(A, /qwen leg: done /g), failed = n(A, /qwen leg: failed/g), empty = n(A, /qwen leg: done[^\n]*evalTok=0\b/g);
row('P3 forced Qwen4 answers', L.length >= 8 && q(L, 0.9) <= 3650 && failed === 0 && empty === 0 && /qwen leg: start [^\n]*model=\S*Q2_K_XL/.test(A), [`first tokens n=${L.length} p50 ${q(L, 0.5)} p90 ${q(L, 0.9)} max ${Math.max(...L)} ms (p90<=3650)`, `won ${won} done ${done} failed ${failed} empty ${empty}`, one(A, /qwen leg: start /), one(A, /qwen leg: done/)]);
row('P4 Broadcast during P3', ra.fps >= 20 && ra.eyeEnd === 'on', [`fps ${ra.fps} (>=20; bc-1202 21.4), eye ${ra.eye} -> ${ra.eyeEnd}`]);
row('P5 forced fallback to Ollama', /local backup: ollama \(llama UNAVAILABLE missing model|local backup: ollama \(llama missing model/.test(B) && rb.ownLlama === 0 && rb.ollamaPs?.length === 1 && /ud-q3_k_xl/.test(rb.ollamaPs[0]) && legs(B).length >= 1, [one(B, /\[Main\] local llama:/), one(B, /local backup: /), one(B, /qwen warm: ok/), `our llama-server procs ${rb.ownLlama}, /api/ps ${JSON.stringify(rb.ollamaPs)}`, `commit ${rb.commitBefore} -> peak ${rb.res?.commitPeak} MB (${rb.res?.pctPeak}%), VRAM free low ${rb.res?.vramFreeLow}`, `leg first tokens ${legs(B).join('/')} ms`]);
row('P6 end and quit release', ra.llamaPids === 1 && ra.llamaGoneAfterExitMs !== null && ra.llamaGoneAfterExitMs <= 5000 && ra.llamaLeft === 0 && ra.gracefulExited === true && rb.gracefulExited === true && rb.ollamaPsAfter?.length === 0, [`A graceful ${ra.gracefulExited} exit ${ra.exitMs} ms, llama gone +${ra.llamaGoneAfterExitMs} ms, left ${ra.llamaLeft}, VRAM ${F.vramIdle} -> ${ra.vramAfter}`, `B graceful ${rb.gracefulExited}, /api/ps after ${JSON.stringify(rb.ollamaPsAfter)}`]);
if (F.error) { ok = false; console.log('RUN ERROR', F.error); }
console.log(ok ? 'PROBE PASS (6/6)' : 'PROBE NOT ALL PASS'); process.exit(ok ? 0 : 1);
