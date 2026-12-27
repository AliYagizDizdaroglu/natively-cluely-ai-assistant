// All numbers for REPORT.md from out/*. No answer text.
import fs from 'node:fs';
import path from 'node:path';
import { rows, q, HERE } from './lib.mjs';
const st = (a) => `p50 ${q(a, .5)} p90 ${q(a, .9)} max ${q(a, 1)} n ${a.filter((x) => x != null).length}`;
const sum = (name, x) => console.log(name.padEnd(30), 'ttft', st(x.map((r) => r.ttft)), '| total', st(x.map((r) => r.total)), '| pass', x.filter((r) => r.pass).length, '/', x.filter((r) => r.pass !== undefined).length);
const Q = rows('quality.jsonl');
for (const rep of [1, 2]) { const x = Q.filter((r) => r.rep === rep); sum(`quality rep${rep} 20 tasks`, x.filter((r) => /^[TN]/.test(r.id))); sum(`quality rep${rep} others`, x.filter((r) => !/^[TN]/.test(r.id))); }
sum('gemini 20 tasks', rows('gemini.jsonl').filter((r) => r.status === 'ok' && /^[TN]/.test(r.id)));
sum('gemini others', rows('gemini.jsonl').filter((r) => r.status === 'ok' && !/^[TN]/.test(r.id)));
sum('gemini all ok', rows('gemini.jsonl').filter((r) => r.status === 'ok'));
console.log('gemini not ok', rows('gemini.jsonl').filter((r) => r.status !== 'ok').map((r) => r.id + ':' + r.status).join(' '));
const C = rows('card.jsonl'); if (C.length) { sum('card (thinking high)', C); console.log('card reasoningChars p50', q(C.map((r) => r.reasoningChars), .5), 'finish!=stop', C.filter((r) => r.finish !== 'stop').map((r) => r.id + ':' + r.finish + ':' + r.status).join(' '), 'fails', C.filter((r) => r.pass === false).map((r) => r.id + ':' + r.why).join(' '), 'ttft<=8000', C.filter((r) => r.ttft <= 8000).length); }
const warm = Q.filter((r) => r.i > 0); sum('speed warm image', warm);
console.log('tokens promptN p50', q(warm.map((r) => r.promptN), .5), 'predN p50/max', q(warm.map((r) => r.predN), .5), q(warm.map((r) => r.predN), 1), 'tps p50', q(warm.map((r) => r.tps), .5), 'promptMs p50', q(warm.map((r) => r.promptMs), .5));
const S = rows('speed.jsonl');
for (const ph of ['cold_warmed', 'cold_nowarm', 'after_text']) { const x = S.filter((r) => r.ph === ph); if (x.length) sum(ph, x); }
console.log('loadMs', st(S.filter((r) => r.loadMs).map((r) => r.loadMs)));
const T = rows('textfx.jsonl');
for (const ph of ['with', 'without']) { const x = T.filter((r) => r.ph === ph); if (x.length) console.log('text', ph.padEnd(8), 'ttft', st(x.map((r) => r.ttft)), 'mean', Math.round(x.reduce((a, r) => a + r.ttft, 0) / x.length), '| tps p50', q(x.map((r) => r.tps), .5), '| total p50', q(x.map((r) => r.total), .5)); }
if (T.length === 40) { const d = [], dt = []; for (const id of [...new Set(T.map((r) => r.id))]) { const m = (ph, k) => { const x = T.filter((r) => r.id === id && r.ph === ph); return x.reduce((a, r) => a + r[k], 0) / x.length; }; d.push(Math.round(m('with', 'ttft') - m('without', 'ttft'))); dt.push(+(m('with', 'tps') - m('without', 'tps')).toFixed(1)); } console.log('paired with-without ttft ms p50', q(d, .5), 'min', q(d, 0), 'max', q(d, 1), '| tps p50', q(dt, .5)); }
const K = rows('cache.jsonl');
for (const ph of ['text_text', 'text_image_text']) { const x = K.filter((r) => r.ph === ph); if (x.length) console.log(ph.padEnd(18), 'ttft', st(x.map((r) => r.ttft)), '| cacheN p50', q(x.map((r) => r.cacheN), .5), 'min', q(x.map((r) => r.cacheN), 0), '| promptN p50', q(x.map((r) => r.promptN), .5)); }
if (fs.existsSync(path.join(HERE, 'out', 'mem.json'))) for (const m of JSON.parse(fs.readFileSync(path.join(HERE, 'out', 'mem.json')))) console.log('mem', m.name.padEnd(16), m.idle ? `base used ${m.base.used} | load peak ${m.loadPeak.peakUsed} free ${m.loadPeak.minFree} | idle ${m.idle.peakUsed} free ${m.idle.minFree} | text ${m.textPeak.peakUsed} free ${m.textPeak.minFree} | image ${m.img ? m.img.peakUsed + ' free ' + m.img.minFree : '-'} | load ${m.loadMs} ms` : `base used ${m.base.used} free ${m.base.free}`);
const MS = rows('memspeed.jsonl');
for (const ph of [...new Set(MS.map((r) => r.ph))]) sum('memspeed ' + ph, MS.filter((r) => r.ph === ph));
const R = rows('rel.jsonl');
for (const ph of [...new Set(R.map((r) => r.ph))]) { const x = R.filter((r) => r.ph === ph); console.log('rel', ph.padEnd(18), 'n', x.length, 'ttft', st(x.map((r) => r.ttft)), 'empty', x.filter((r) => r.empty).length, 'bad', x.filter((r) => r.status !== 'ok').length, ph.startsWith('abort') ? `aborted ${x.filter((r) => r.abortedStatus === 'aborted').length} afterChunks max ${q(x.map((r) => r.abortedChunks), 1)}` : `pass ${x.filter((r) => r.pass).length}/${x.filter((r) => r.pass !== undefined).length}`); }
const all = [...Q.map((r) => ({ ...r, src: 'quality' })), ...S, ...MS, ...T, ...K, ...R];
console.log('ALL app-settings requests', all.length, 'empty', all.filter((r) => !r.chars).length, 'maxGap', q(all.map((r) => r.maxGapMs), 1), 'gap>4s', all.filter((r) => r.maxGapMs > 4000).length, 'ttft>8s', all.filter((r) => r.ttft > 8000).length, 'think', all.filter((r) => r.reasoningChars || r.thinkLeak).length, 'loop', all.filter((r) => r.loop).length, 'refusal', all.filter((r) => r.refusal).length, 'length', all.filter((r) => r.finish === 'length').length, 'status', JSON.stringify(all.reduce((a, r) => (a[r.status] = (a[r.status] ?? 0) + 1, a), {})));
console.log('noimg pass', rows('noimg.jsonl').filter((r) => r.pass).map((r) => r.id).join(' '), 'of', rows('noimg.jsonl').length);
