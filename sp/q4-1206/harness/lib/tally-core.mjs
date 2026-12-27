// bq-1204 tally core (PREREG r3.1 2.1-3.4, 4): blocks + blind KEY + verdicts -> every gate, the verdict, the numbers behind them.
// Pure (no file access): tally.mjs loads the files. Refuses on a verdict outside the roster, an ungraded file, a calibration
// without its original, a KEY entry without a completed block. Output carries numbers and ids only (no answer text).
import { ROSTERS, buildFile, computeQuality, qualityGates, gateG1, gateS1, gateS2, gateS3, gateS4, gateM1, gateL1, gateF1, gateC1, fails34, decide, DEADLINE_MS } from './gates.mjs';
import { median, p90 } from './stats.mjs';

// a real request whose FIRST attempt failed has no first word, whatever the retry did (PREREG 2.2: never dropped, never hidden)
const fwOf = (r) => (r.ttft == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') ? Infinity : r.ttft);               // r3: no first word = +infinity
const QUALITY_KINDS = ['NAT-quality', 'ER-quality'];

export function tallyData({ rosters, blocks, key, verdicts, events = [], nboot = 10000 }) {
  const byId = new Map(blocks.map((b) => [b.header.id, b]));
  const complete = (b) => b.header.status === 'complete';
  // ---- quality files from the blind KEY -------------------------------------------------------------------------------------
  const files = [], seen = new Set(), reasonsOf = new Map();
  for (const [tag, e] of Object.entries(key)) {
    if (e.kind !== 'quality') continue;
    const blk = byId.get(e.block); if (!blk || !complete(blk)) throw new Error(`KEY ${tag}: no completed block ${e.block}`);
    const dup = `${e.model}/${e.repeat}/${e.roster}`; if (seen.has(dup)) throw new Error(`KEY: two quality files for ${dup}`); seen.add(dup);
    if (!verdicts[tag]) throw new Error(`ungraded: no verdicts for ${tag}`);
    const reasons = {}; for (const r of blk.records) if (r.roster === e.roster && r.status !== 'ok') reasons[r.id] = r.status;
    reasonsOf.set(tag, reasons);
    files.push({ tag, model: e.model, repeat: e.repeat, mode: e.mode, roster: e.roster, block: e.block, ...buildFile(rosters[e.roster], verdicts[tag], reasons) });
  }
  // ---- G1 calibration ---------------------------------------------------------------------------------------------------------
  const pairs = [];
  for (const [tag, e] of Object.entries(key)) {
    if (e.kind !== 'calib') continue;
    const orig = files.find((f) => f.tag === e.of); if (!orig) throw new Error(`KEY ${tag}: calibration original ${e.of} is not a graded quality file`);
    if (!verdicts[tag]) throw new Error(`ungraded: no verdicts for ${tag}`);
    pairs.push({ orig, regrade: buildFile(rosters[orig.roster], verdicts[tag], reasonsOf.get(orig.tag)) });
  }
  const G1 = gateG1(pairs);
  const quality = computeQuality({ rosters, files, nboot });
  const qg = qualityGates(quality, { g1ok: G1.state === 'PASS' });
  const matched = quality.matched, isMatched = (f) => matched[f.model].includes(f.repeat);
  const mfiles = files.filter(isMatched);

  // ---- speed (b1) -----------------------------------------------------------------------------------------------------------
  const b1 = (blk) => blk.records.filter((r) => r.roster === 'b1');
  const latestBy = (pred) => { const m = {}; for (const b of blocks) if (complete(b) && pred(b.header)) { const k = b.header.model; if (!m[k] || m[k].header.startedAtMs < b.header.startedAtMs) m[k] = b; } return m; };
  const er = latestBy((h) => h.kind === 'ER-quality'), speedB = latestBy((h) => h.kind === 'speed'), load = latestBy((h) => h.kind === 'LOAD');
  const erFW = (m) => (er[m] ? b1(er[m]).map(fwOf) : []);
  const C1 = gateC1({ qErFW: erFW('Q'), qCacheHit: er.Q ? b1(er.Q).map((r) => !!r.cacheHit) : [] });
  const c1ok = C1.state === 'PASS';
  const S1 = gateS1({ bFW: erFW('B'), qFW: erFW('Q'), c1ok });
  // COLD validity (r3.1): no first word is ALWAYS valid (+inf); Bonsai valid iff prompt_n >= 90 % of the prompt; Qwen iff prompt time >= 40 % of the phase median
  const cold = { B: [], Q: [] }, invalidCold = { B: 0, Q: 0 };
  for (const m of ['B', 'Q']) if (speedB[m]) {
    const rs = b1(speedB[m]).filter((r) => r.mode === 'COLD'), med = median(rs.filter((r) => r.ttft != null && r.promptMs != null).map((r) => r.promptMs));
    for (const r of rs) {
      const valid = fwOf(r) === Infinity || (m === 'B' ? r.promptTokens >= 0.9 * r.promptTotal : r.promptMs >= 0.4 * med);
      if (valid) cold[m].push(fwOf(r)); else invalidCold[m]++;
    }
  }
  const S2 = gateS2({ bFW: cold.B, qFW: cold.Q });
  const natFW = (m) => mfiles.filter((f) => f.model === m && f.mode === 'NAT' && f.roster === 'b1').flatMap((f) => b1(byId.get(f.block)).map(fwOf));
  const S3 = gateS3({ bFW: natFW('B'), qFW: natFW('Q') });
  // S4
  let S4, S4ref = {};
  if (!load.B || !load.Q) S4 = { state: 'UNDECIDED', why: 'LOAD blocks missing' };
  else {
    const ids = new Set(b1(load.B).map((r) => r.id));
    const natRecs = mfiles.filter((f) => f.model === 'B' && f.mode === 'NAT' && f.roster === 'b1').flatMap((f) => b1(byId.get(f.block)).filter((r) => ids.has(r.id) && r.tokPerS != null).map((r) => r.tokPerS));
    const eff = [load.B.header.effect, load.Q.header.effect]; const effect = eff.includes('off') ? 'off' : eff.every((x) => x === 'on') ? 'on' : 'unknown';
    S4ref = { bNatRef: median(natRecs), n: natRecs.length };
    const baseline = load.Q.header.baselineFps;   // PREREG: block 7's no-model window only; < 24 fps -> S4 INCONCLUSIVE (REVIEW2 T1: no block-8 fallback)
    S4 = gateS4({ baseline, bFps: b1(load.B).filter((r) => r.fps != null).map((r) => r.fps), qFps: b1(load.Q).filter((r) => r.fps != null).map((r) => r.fps),
      bFW: b1(load.B).map(fwOf), qFW: b1(load.Q).map(fwOf), bDecode: median(b1(load.B).filter((r) => r.tokPerS != null).map((r) => r.tokPerS)), bNatRef: S4ref.bNatRef,
      started: load.B.header.broadcastStarted !== false && load.Q.header.broadcastStarted !== false, effect, c1ok });
  }
  // M1: footprint = max over completed non-voided non-LOAD (quality + speed) blocks of (peak - preflight baseline)
  const foot = (m) => { const v = blocks.filter((b) => complete(b) && b.header.model === m && (QUALITY_KINDS.includes(b.header.kind) || b.header.kind === 'speed') && b.header.peakMB != null).map((b) => b.header.peakMB - b.header.baselineMB); return v.length ? Math.max(...v) : NaN; };
  const bOnGpu = blocks.filter((b) => complete(b) && b.header.model === 'B').every((b) => b.header.onGpu === true);
  const M1 = gateM1({ fB: foot('B'), fQ: foot('Q'), bOnGpu });
  // L1 / F1 / detectors: over the matched quality files
  const ansOf = (m) => mfiles.filter((f) => f.model === m).flatMap((f) => { const blk = byId.get(f.block), by = new Map(blk.records.filter((r) => r.roster === f.roster).map((r) => [r.id, r])); return rosters[f.roster].ids.map((id) => by.get(id) ?? null); });
  const nonEmpty = (r) => r && r.status === 'ok' && r.spoken && r.spoken.trim().length > 0;
  const L1 = gateL1({ B: ansOf('B').map((r) => ({ empty: !nonEmpty(r), words: r?.words ?? 0 })), Q: ansOf('Q').map((r) => ({ empty: !nonEmpty(r), words: r?.words ?? 0 })) });
  const F1 = gateF1({ B: ansOf('B').filter(nonEmpty).map((r) => r.checks ?? {}), Q: ansOf('Q').filter(nonEmpty).map((r) => r.checks ?? {}) });
  const counts = {};
  for (const m of ['B', 'Q']) {
    const a = ansOf(m), ne = a.filter(nonEmpty);
    const own = blocks.filter((b) => b.header.model === m && b.header.kind !== 'coding' && b.header.status !== 'void-external' && b.header.status !== 'skipped-time' && b.header.status !== 'skipped-load');
    counts[m] = { garbage: ne.filter((r) => r.flags?.garbage).length, language: ne.filter((r) => r.flags?.language).length, runaway: ne.filter((r) => r.flags?.runaway).length, leak: ne.filter((r) => r.flags?.leak).length,
      empty: a.filter((r) => r && r.status === 'empty').length, errors: own.reduce((s, b) => s + b.records.reduce((x, r) => x + (r.reqErrors ?? 0), 0), 0) + events.filter((e) => e.type === 'load-fail' && e.model === m).length,
      restarts: own.reduce((s, b) => s + (b.header.restarts ?? 0), 0) };
    counts[m].errors += own.reduce((s, b) => s + (b.header.exceptions ?? 0), 0);   // a void-error block's exception is an error event (its records were lost)
  }
  const F34 = fails34({ B: counts.B, Q: counts.Q });
  const missingReasons = { B: {}, Q: {} };
  for (const f of mfiles) for (const v of Object.values(f.missing)) missingReasons[f.model][v] = (missingReasons[f.model][v] ?? 0) + 1;

  const gates = { ...qg, G1, S1, S2, S3, S4, M1, L1, F1, C1, F34 };
  const decision = decide(gates);
  // reported-only numbers: per (model, mode) b1 first-word p50/p90, deadline misses, full-read share
  const perMode = {};
  for (const b of blocks.filter((x) => complete(x))) for (const [mode, rs] of Object.entries(Object.groupBy(b1(b), (r) => r.mode))) {
    const k = `${b.header.model}/${mode}`, fw = rs.map(fwOf); const o = (perMode[k] ??= { n: 0, fw: [], full: 0 });
    o.n += rs.length; o.fw.push(...fw); o.full += rs.filter((r) => r.fullRead).length;
  }
  const modeTable = Object.fromEntries(Object.entries(perMode).map(([k, o]) => [k, { n: o.n, p50: median(o.fw), p90: p90(o.fw), misses: o.fw.filter((x) => x > DEADLINE_MS).length, fullReadShare: +(o.full / o.n).toFixed(3) }]));
  // informational coding check (PREREG 1.6): passes per model, never in the verdict
  const coding = {}; for (const m of ['B', 'Q']) { const b = latestBy((h) => h.kind === 'coding')[m]; if (b) coding[m] = { passes: b.records.filter((r) => r.pass).length, n: b.records.length }; }
  return { quality, files: quality.perFile, gates, decision, counts, missingReasons, coding, speed: { S1, S2, S3, S4, C1, nCold: { B: cold.B.length, Q: cold.Q.length }, invalidCold, S4ref, modeTable }, calibrationPairs: G1.rows ?? [] };
}
