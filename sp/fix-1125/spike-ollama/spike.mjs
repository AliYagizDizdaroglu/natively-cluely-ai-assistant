// Task 0 spike: local Ollama only. Prints counts/ms only, never generated text.
const H = 'http://127.0.0.1:11434', MODEL = 'qwen3.8-27b:ud-q3_k_xl';
const OPTIONS = { temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_ctx: 16384, num_batch: 2048, num_predict: 1024 };
const deadline = new Date(); deadline.setHours(5, 33, 0, 0);
const left = () => deadline - Date.now();
const out = {};
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const now = () => performance.now();

const para = 'The quarterly planning review covered staffing, tooling, and rollout schedules for several unrelated internal teams. ';
function prompt(nonce, targetChars = 17000) { // nonce first: no shared prefix, so no prompt-cache flattery
  let s = `Ref ${nonce}. `; let i = 0;
  while (s.length < targetChars) s += `(${i++}) ` + para;
  return s + '\nIn two short sentences, say what the text above is about.';
}
async function ps() { const j = await (await fetch(H + '/api/ps')).json(); return (j.models || []).map(m => ({ name: m.name, size_vram: m.size_vram, size: m.size, expires_at: m.expires_at })); }
async function unload() {
  await fetch(H + '/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, keep_alive: 0 }) }).then(r => r.text());
  for (let i = 0; i < 20; i++) { if (!(await ps()).length) return; await sleep(500); }
  throw new Error('unload did not complete');
}

async function chat(nonce, o = {}) {
  const ac = new AbortController(); const t0 = now();
  const r = { ttft: null, emptyBeforeFirst: 0, lines: 0, nonEmpty: 0, doneOnly: false, aborted: false, err: null, promptTok: null, evalTok: null, status: null };
  const timer = o.abortAfterMs != null ? setTimeout(() => { r.aborted = true; ac.abort(); }, o.abortAfterMs) : null;
  try {
    const res = await fetch(H + '/api/chat', { method: 'POST', signal: ac.signal,
      body: JSON.stringify({ model: MODEL, stream: true, think: false, keep_alive: o.keep_alive ?? -1,
        options: { ...OPTIONS, num_predict: o.numPredict ?? 40 }, messages: [{ role: 'user', content: prompt(nonce) }] }) });
    r.status = res.status;
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true }); let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1); if (!line) continue;
        const j = JSON.parse(line); r.lines++;
        const c = j.message?.content;
        if (c === '' || c === undefined) { if (r.ttft === null) r.emptyBeforeFirst++; }
        else { r.nonEmpty++; if (r.ttft === null) r.ttft = now() - t0; }
        if (o.abortAfterTokens && r.nonEmpty >= o.abortAfterTokens) { r.aborted = true; ac.abort(); }
        if (j.done) { r.promptTok = j.prompt_eval_count; r.evalTok = j.eval_count; r.doneOnly = r.nonEmpty === 0; r.doneReason = j.done_reason; }
      }
    }
  } catch (e) { if (!r.aborted) r.err = String(e.message).slice(0, 80); }
  finally { if (timer) clearTimeout(timer); }
  r.totalMs = now() - t0; return r;
}
const stat = a => { a = a.filter(x => x != null).sort((x, y) => x - y); return { n: a.length, min: Math.round(a[0]), med: Math.round(a[a.length >> 1]), max: Math.round(a[a.length - 1]) }; };
const stop = (name) => { if (left() < 0) { log('TIME LIMIT: skipping', name); out.skipped = [...(out.skipped || []), name]; return true; } return false; };

log('start; minutes left', Math.round(left() / 60000));
{ const t = now(); await sleep(500); const d = now() - t; out.timerCal500 = Math.round(d); log('timer cal (500 ms sleep) =', Math.round(d)); }
const w = await chat('warm0'); out.warmFirstCall = { ttft: Math.round(w.ttft ?? -1), err: w.err, status: w.status }; log('warm0', JSON.stringify(out.warmFirstCall));
const idle = []; const ctxs = [];
for (let i = 0; i < 5; i++) { const r = await chat('idle' + i + Math.random()); idle.push(r.ttft); ctxs.push(r.promptTok); }
out.idle = stat(idle); out.promptTok = ctxs; log('idle TTFT', JSON.stringify(out.idle), 'promptTok', ctxs.join(','));
const base = out.idle.med;

if (!stop('SP3')) {
  const rs = []; for (let i = 0; i < 4; i++) rs.push(await chat('sp3' + i + Math.random(), { numPredict: i === 3 ? 300 : 40 }));
  out.SP3 = { runs: rs.length, emptyBeforeFirst: rs.map(r => r.emptyBeforeFirst), doneOnly: rs.filter(r => r.doneOnly).length, linesTotal: rs.map(r => r.lines), nonEmpty: rs.map(r => r.nonEmpty), doneReasons: rs.map(r => r.doneReason) };
  const d = await chat('sp3d' + Math.random(), { numPredict: 1 });
  out.SP3.numPredict1 = { nonEmpty: d.nonEmpty, lines: d.lines, emptyBeforeFirst: d.emptyBeforeFirst, doneOnly: d.doneOnly };
  log('SP3', JSON.stringify(out.SP3));
}

if (!stop('SP4')) { out.SP4 = { ps: await ps() }; log('SP4', JSON.stringify(out.SP4.ps)); }

async function sp2(label, mkA) {
  const bs = [];
  for (let i = 0; i < 5; i++) {
    if (left() < 90000) { out.skipped = [...(out.skipped || []), `${label} rep ${i + 1}+`]; break; }
    await mkA(i);
    const b = await chat(`sp2${label}B${i}${Math.random()}`, { numPredict: 40 });
    bs.push(b.ttft); await sleep(300);
  }
  out['SP2_' + label] = { ...stat(bs), all: bs.map(x => Math.round(x)) }; log('SP2', label, JSON.stringify(out['SP2_' + label]), 'baseline med', base);
}
if (!stop('SP2')) {
  await sp2('midPromptEval', i => chat('sp2A' + i + Math.random(), { abortAfterMs: Math.round(base * 0.4), numPredict: 200 }));
  if (!stop('SP2gen')) await sp2('midGeneration', i => chat('sp2A' + i + Math.random(), { abortAfterTokens: 3, numPredict: 400 }));
  if (!stop('SP2overlap')) {
    const bs = [];
    for (let i = 0; i < 3 && left() > 90000; i++) {
      const a = chat('sp2oA' + i + Math.random(), { abortAfterMs: 15000, numPredict: 400 });
      await sleep(Math.round(base * 0.5));
      const b = await chat('sp2oB' + i + Math.random(), { numPredict: 40 }); bs.push(b.ttft); await a;
    }
    out.SP2_overlapNoAbort = { ...stat(bs), all: bs.map(x => Math.round(x)) }; log('SP2 overlap(no abort)', JSON.stringify(out.SP2_overlapNoAbort));
  }
}

if (left() > 150000) {
  await unload(); log('SP1 unloaded');
  const a = await chat('sp1a' + Math.random(), { abortAfterMs: 6000, numPredict: 40 });
  const p6 = await ps();
  await sleep(30000);
  const p36 = await ps();
  const b = await chat('sp1b' + Math.random(), { numPredict: 40 });
  out.SP1 = { aAborted: a.aborted, aFirstTokenBeforeAbort: a.ttft, psRightAfterAbort: p6.length, psAfter30s: p36.map(m => ({ name: m.name, vram: m.size_vram, exp: m.expires_at })), bTtftMs: Math.round(b.ttft), bWasWarm: p36.length > 0 };
  log('SP1', JSON.stringify(out.SP1));
} else { out.skipped = [...(out.skipped || []), 'SP1']; log('TIME LIMIT: skipping SP1'); }

const fin = await chat('final' + Math.random(), { numPredict: 8, keep_alive: -1 });
out.finalWarm = { ttft: Math.round(fin.ttft ?? -1), psCount: (await ps()).length };
out.endedAt = new Date().toTimeString().slice(0, 8);
console.log('\nJSON ' + JSON.stringify(out));
