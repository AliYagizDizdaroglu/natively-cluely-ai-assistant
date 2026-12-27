// check-smoke.mjs: reads what smoke-run.mjs left (facts.json + runA/runB/runC/runD.debug.log) and prints PASS or FAIL per DESIGN smoke observation 1-8.
//   node check-smoke.mjs <smokeDir>      node check-smoke.mjs --latest <outRoot>
// Exit 0 only when all eight PASS; 1 otherwise (a missing file is a FAIL naming the file). Prints log LINES that carry no prompt or answer text:
// guard, hedge, llama and qwen-leg lines are numbers and model names only. Nothing is played, started or killed here.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
let dir = argv[0];
if (argv[0] === '--latest') dir = fs.readFileSync(path.join(argv[1], 'LATEST-SMOKE.txt'), 'utf8').trim();
if (!dir) { console.log('usage: check-smoke.mjs <smokeDir> | --latest <outRoot>'); process.exit(2); }
const read = (f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } };
const facts = (() => { try { return JSON.parse(read('facts.json')); } catch { return null; } })();
const logs = { A: read('runA.debug.log'), Abefore: read('runA-before-close.debug.log'), B: read('runB.debug.log'), C: read('runC.debug.log'), D: read('runD.debug.log') };
const lines = (t, re) => (t ?? '').split(/\r?\n/).filter((l) => re.test(l));
const first = (t, re) => lines(t, re)[0]?.replace(/^\S+\s+\[\w+\]\s*/, '') ?? null;
const results = [];
const obs = (n, title, good, evidence) => { results.push(good); console.log(`${good ? 'PASS' : 'FAIL'} ${n} ${title}`); for (const e of evidence.filter(Boolean)) console.log(`       ${e}`); };
const p50 = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

if (!facts) { console.log(`FAIL all: ${path.join(dir, 'facts.json')} missing or unreadable`); process.exit(1); }
const A = logs.A ?? logs.Abefore ?? '';
const runA = facts.runs?.A ?? {}, runB = facts.runs?.B ?? {}, runC = facts.runs?.C ?? {}, runD = facts.runs?.D ?? {};
const guardLinesA = lines(A, /\[Answer\] guard: /);

// 1. env reaches the process; control with the guard off
const llamaOn = first(A, /\[Main\] local llama: on /), guardOn = first(A, /\[Main\] answer guard: on \(default\)/);
const guardOff = first(logs.B, /\[Main\] answer guard: off/);
const answersB = lines(logs.B, /verbal hedge: won by|\[Answer\] budget:/).length;
const guardLinesB = lines(logs.B, /\[Answer\] guard: /).length;
const noAudio = ['A', 'B'].filter((r) => /Rust module missing/.test(logs[r] ?? ''));   // 12-11: the WT had no native audio module; nothing was heard
obs(1, 'env reaches the process; guard-off control', noAudio.length === 0 && !!guardOn && !!llamaOn && /port=8092/.test(llamaOn ?? '') && !!guardOff && answersB >= 1 && guardLinesB === 0,
    [noAudio.length ? 'native audio module MISSING in run(s) ' + noAudio.join(',') + ': the app heard nothing' : 'native audio module loaded', guardOn, llamaOn && llamaOn.slice(0, 140), guardOff, `control run B: ${answersB} answered lines, ${guardLinesB} guard lines (want >=1 and 0)`]);

// 2. real server spawned, ready, warm; port 8092 in its command line; VRAM; Ollama empty
const iSp = A.search(/local llama: spawned pid=/), iRd = A.search(/local llama: ready /), iWm = A.search(/local llama: warm ok /);
const seq = iSp >= 0 && iRd > iSp && iWm > iRd;
const cmdOk = (runA.llama ?? []).some((p) => /--port\s+8092/.test(p.cmd));
const ollamaEmpty = Array.isArray(runA.ollamaPs) && runA.ollamaPs.length === 0;
obs(2, 'the app spawns the real server: spawned -> ready -> warm ok', seq && cmdOk && ollamaEmpty,
    [first(A, /local llama: spawned pid=/), first(A, /local llama: ready /), first(A, /local llama: warm ok /),
     `llama-server.exe command line carries --port 8092: ${cmdOk}`, `VRAM MiB before ${facts.vramBeforeA} -> ready ${runA.vramReady} (nvidia-smi total; per-process VRAM is not shown by WDDM)`,
     `Ollama /api/ps models: ${JSON.stringify(runA.ollamaPs)}`]);

// 3. answer 2 by qwen-local through the guard, first token within 8333 ms
const iQ = A.search(/verbal hedge: won by qwen-local/);
const afterQ = iQ >= 0 ? A.slice(iQ) : '';
const guardAfterQ = first(afterQ, /\[Answer\] guard: /);
const ft = [...A.matchAll(/qwen leg: first token at (\d+)ms \(leg (\d+)ms\)/g)].map((m) => ({ since: Number(m[1]), leg: Number(m[2]) }));
const ftOk = ft.length > 0 && ft[0].leg <= 8333;
obs(3, 'local answer through the guard (drill both@2)', iQ >= 0 && /guard: pass/.test(guardAfterQ ?? '') && ftOk,
    [first(A, /verbal hedge: won by qwen-local/), guardAfterQ, ft[0] ? `qwen leg first token: ${ft[0].since} ms since the question, leg ${ft[0].leg} ms (limit 8333)` : 'no qwen leg first-token line',
     first(A, /qwen leg: done /), 'not in the debug log: the bubble and answeredBy; the won-by-qwen-local line and the done line stand in for them']);

// 4. real Gemini through the guard: pass held=Nc, p50 0
const gem = [];
const aLines = A.split(/\r?\n/);
let lastWinner = null;
for (const l of aLines) {
    const w = l.match(/verbal hedge: won by (\S+)/); if (w) lastWinner = w[1];
    const g = l.match(/\[Answer\] guard: pass held=(\d+)c/); if (g && /^gemini-3\.[15]-flash-lite$/.test(lastWinner ?? '')) gem.push(Number(g[1]));
}
obs(4, 'real Gemini through the guard: pass, held p50 = 0 c', gem.length >= 1 && p50(gem) === 0,
    [`Gemini-won answers with a guard pass line: ${gem.length}`, `held chars: ${JSON.stringify(gem)} p50 ${p50(gem)}`]);

// 5. live trip: meta@3 -> trip kind=meta_subject action=retry -> pass
const iT = A.search(/\[Answer\] guard: trip kind=meta_subject[^\n]*action=retry/);
const passAfterTrip = iT >= 0 && /\[Answer\] guard: pass/.test(A.slice(iT + 10));
obs(5, 'live trip: guard trip meta_subject retry -> redirect -> pass', iT >= 0 && passAfterTrip,
    [first(A, /\[Answer\] guard: trip kind=meta_subject/), passAfterTrip ? first(A.slice(iT + 10), /\[Answer\] guard: pass/) : 'no pass after the trip',
     'not shown by this check: that no meta text reached the screen (the debug log holds no bubble text); read the trip line and the retry only']);

// 6. end of meeting: server gone, VRAM back
const stopped = /local llama: stopped/.test(logs.A ?? '');
const gone = (runA.llamaAfter ?? ['x']).length === 0;
const vramBack = Number.isFinite(runA.vramAfter) && runA.vramAfter <= facts.vramBeforeA + 500;   // 500 MiB: provisional tolerance for desktop VRAM drift, not derived
obs(6, 'meeting end -> no llama-server, VRAM back to baseline', gone && vramBack && runA.gracefulExited === true,
    [`graceful close (taskkill without /F) exited: ${runA.gracefulExited} in ${runA.gracefulMs} ms`, `llama-server.exe left: ${(runA.llamaAfter ?? []).length}`,
     `VRAM MiB before ${facts.vramBeforeA} -> after ${runA.vramAfter} (limit before + 500)`, `'stopped' line ${stopped ? 'seen' : 'NOT seen: the close was the quit path (killLlamaSync logs nothing); endMeeting itself has no harness hook'}`]);

// 7. flag off: Ollama warm, no llama ever
const llamaLinesB = lines(logs.B, /local llama: (?!off\b)/).length;   // 12-11: the startup line 'local llama: off' is the flag-off proof, not a spawn
obs(7, 'flag OFF run: qwen warm ok (Ollama), no llama-server ever spawned', /qwen warm: ok/.test(logs.B ?? '') && llamaLinesB === 0 && runB.llamaSeen === 0,
    [first(logs.B, /qwen warm: ok/), `local llama lines in run B: ${llamaLinesB}`, `llama-server.exe seen by the 5 s sampler: ${runB.llamaSeen}`]);

// 8. orphan: hard kill of the electron main, no /T
const killedOk = runC.killed === true && (runC.llamaBefore ?? []).length >= 1;
const goneFast = Number.isFinite(runC.llamaGoneMs) && runC.llamaGoneMs <= 5000;
const stale = first(logs.D, /local llama: stale killed/);
const dStop = (facts?.stops ?? []).find((x) => x.tag === 'D'); const dStopLeft = dStop ? dStop.after5s.filter((p) => p.name === 'llama-server.exe').length : 1;   // 12-11: the D close cannot be graceful (windows hide); app:stop is the close
obs(8, 'orphan: taskkill /F on the electron main -> no llama-server within 5 s; next start clean', killedOk && goneFast && dStopLeft === 0,
    [`llama-server.exe before the kill: ${(runC.llamaBefore ?? []).length}; main pid ${runC.mainPid}`, `gone after ${runC.llamaGoneMs ?? 'NOT gone in 30 s'} ms (limit 5000)`,
     stale ? `next start: ${stale}` : 'next start logged no stale line (nothing was left)', `our llama-server.exe 5 s after run D was stopped (app:stop): ${dStopLeft}`]);

if (facts.error) console.log(`NOTE smoke-run stopped with an error: ${facts.error}`);
const all = results.length === 8 && results.every(Boolean);
console.log(all ? 'SMOKE PASS (8/8)' : `SMOKE FAIL (${results.filter(Boolean).length}/8)`);
process.exit(all ? 0 : 1);
