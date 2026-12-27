// Calibration of the guard WIRING (PLAN L-g, cal-guard-built.cjs): the harness's chain + built guard must trip on exactly the 11 known q4-1209 cases and on 0 of MAIN's
// golden Gemini answers. Answers are read IN-PROCESS and only counts / ids are printed (never text).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RUNS } from '../config.mjs';
import { chain, parts, chunksOf } from './helpers.mjs';

const Q4 = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1209/night/out';
const tripsOn = async (text) => { const r = await chain.run(chunksOf(String(text ?? ''), 8, 1, 0), { guardMode: 'retry' }); return r.trip?.kind ?? null; };

test('calibration: q4-1209 out/: the wired chain trips on the SAME answers as classifyHead (cal-guard-built.cjs: 11 hits) - and on nothing else', { skip: !fs.existsSync(Q4) && 'q4-1209 out/ not present' }, async () => {
  const hits = [], direct = []; let n = 0;
  for (const f of fs.readdirSync(Q4).filter((x) => /^[a-zA-Z0-9]+-?(fu|full)?\d*\.json$/.test(x) && !/^(s0|s1|fstar|gate|calibration|probes)/.test(x))) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(Q4, f), 'utf8')); } catch { continue; }
    for (const r of j.records ?? []) { n++; const k = await tripsOn(r.spoken); if (k) hits.push(`${f} ${r.id} ${k}`); if (parts.G.classifyHead(String(r.spoken ?? ''))) direct.push(`${f} ${r.id} ${parts.G.classifyHead(String(r.spoken ?? ''))}`); }
  }
  console.log(`# calibration q4-1209 out: answers ${n} trips ${hits.length}`);
  assert.equal(n, 1128); assert.equal(hits.length, 11); assert.deepEqual(hits, direct);
});
test('calibration: MAIN golden Gemini answers (all run folders): 0 trips', { skip: !fs.existsSync(RUNS) && 'MAIN golden runs not present' }, async () => {
  let n = 0; const hits = [];
  for (const run of fs.readdirSync(RUNS)) {
    const d = path.join(RUNS, run); if (!fs.statSync(d).isDirectory()) continue;
    for (const f of fs.readdirSync(d).filter((x) => /^interview60\.answers\.gemini.*\.json$/.test(x) && !x.includes('.stale-'))) {
      let j; try { j = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; }
      for (const [id, r] of Object.entries(j)) if (r && typeof r === 'object') { n++; if (await tripsOn(r.spoken)) hits.push(`${run.slice(0, 19)} ${id}`); }
    }
  }
  console.log(`# calibration MAIN golden: answers ${n} trips ${hits.length}`);
  assert.equal(n, 6218); assert.deepEqual(hits, []);
});
test('calibration sanity: the calibration would notice a wiring that does not guard (guard mode off trips on nothing; a planning head with the guard on trips)', async () => {
  const r = await chain.run(chunksOf('The interviewer is asking about caches. A cache stores hot data.', 4, 5, 0), { guardMode: null }); assert.equal(r.trip, null);
  assert.equal(await tripsOn('The interviewer is asking about caches. A cache stores hot data.'), 'meta_subject'); assert.equal(await tripsOn('A cache stores hot data.'), null);
});
