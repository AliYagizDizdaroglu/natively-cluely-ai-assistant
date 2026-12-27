// node score.mjs <label...>  Marks of DESIGN-v2.md 6A from raw/<label>.jsonl. Prints ids and numbers only.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), labels = process.argv.slice(2); if (!labels.length) throw new Error('usage: score.mjs <label...>');
const { LINES } = await import('./lines.mjs'), { LINES_B } = await import('./lines-b.mjs');
const filler = new Set([...LINES, ...LINES_B].filter((l) => l.kind === 'N' && l.parts.map((p) => p.text).join(' ').trim().split(/\s+/).length <= 2).map((l) => l.id)); // the "15 short fillers" of 6A
const pct = (a, p) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.ceil(p * a.length) - 1)] : '-');
const mean = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : '-');

function read(label) {
  const rows = fs.readFileSync(path.join(HERE, 'raw', `${label}.jsonl`), 'utf8').split('\n').filter(Boolean).map((s) => JSON.parse(s));
  const meta = rows.find((r) => r.type === 'meta'), end = rows.find((r) => r.type === 'end'), lines = rows.filter((r) => r.type === 'line');
  const all = (k) => rows.flatMap((r) => r[k] ?? []).sort((a, b) => a.t - b.t);
  const ev = all('ev'), voided = new Set(ev.filter((e) => e.k === 'void').map((e) => `${e.gen}:${e.id}`));
  const stops = all('vad').filter((v) => !v.on).map((v) => v.t);
  const calls = all('calls').filter((c) => !voided.has(`${c.gen}:${c.id}`));
  const advice = new Map(all('advice').map((a) => [`${a.gen}:${a.id}`, a]));
  lines.forEach((l, i) => {
    const until = lines[i + 1]?.start ?? Infinity;
    l.calls = calls.filter((c) => c.t >= l.start && c.t < until).map((c) => {
      const stop = stops.filter((s) => s >= l.start && s <= c.t - 800).at(-1); // design: the latest voice stop at least 0.8 s before the call
      return { ...c, stop, delay: stop === undefined ? undefined : c.t - stop, advice: advice.get(`${c.gen}:${c.id}`) };
    });
    l.lastStop = stops.filter((s) => s >= l.start && s < until).at(-1);
    l.label = label;
  });
  return { label, meta, end, lines, ev };
}

const q = (l) => l.calls.filter((c) => c.kind === 'question');
const second = (l) => q(l).filter((c) => (c.stop !== undefined ? c.stop > l.start + l.p2 : c.t > l.start + l.p2 + 800));
const OK = { Q: (l) => q(l).length > 0, N: (l) => q(l).length === 0, L: (l) => second(l).length > 0, O: (l) => q(l).some((c) => c.easy === false) && !q(l).some((c) => c.easy === true),
  P: (l) => q(l).length > 0, S: (l) => q(l).length > 0 && second(l).length > 0 && q(l).length >= 2 };
const inTime = (l) => l.lastStop !== undefined && l.calls.some((c) => c.t - l.lastStop >= 600 && c.t - l.lastStop <= 2000); // 600: the app rule since a1 (noisy calls 0.71-0.85 s after the stop); the 2.0 s mark itself is unchanged

function score(name, runs) {
  const lines = runs.flatMap((r) => r.lines), ev = runs.flatMap((r) => r.ev), k = runs.length, out = [];
  const whole = lines.filter((l) => l.cutAt == null); // cut lines are scored apart
  let allPass = true;
  const mark = (title, set, bad, allowed, value) => {
    const miss = set.filter(bad), pass = set.length ? miss.length <= allowed : null; if (pass === false) allPass = false;
    out.push(`${pass === null ? 'n/a ' : pass ? 'PASS' : 'FAIL'} ${title}: ${value ? value(set.length, miss.length) : `${set.length - miss.length}/${set.length}`} (allowed ${allowed})${miss.length ? ' ids ' + miss.map((l) => l.id).join(' ') : ''}`);
  };
  const of = (kind) => whole.filter((l) => l.kind === kind);
  mark('rejected questions called "question" [6A: >=29 of 30]', of('Q'), (l) => !OK.Q(l), k);
  mark('non-questions called "question" [<=2 of 50]', of('N'), (l) => !OK.N(l), 2 * k, (n, m) => `${m}/${n}`);
  mark('noisy lines with no call by 2.0 s [<=1 of ~35; fillers apart]', whole.filter((l) => l.noise && !filler.has(l.id)), (l) => !inTime(l), k, (n, m) => `${m}/${n}`);
  mark('lead-ins: second half called [10 of 10]', of('L'), (l) => !OK.L(l), 0);
  mark('openers handed off, not answered [4 of 4]', of('O'), (l) => !OK.O(l), 0);
  const quota = ev.filter((e) => e.k === 'log' && /quota=yes/.test(e.x)).length, spoke = ev.filter((e) => e.k === 'log' && /spoke in tool mode/.test(e.x)).length;
  if (quota > 0 || spoke > k) allPass = false;
  out.push(`${quota ? 'FAIL' : 'PASS'} quota closes: ${quota} (allowed 0)`, `${spoke > k ? 'FAIL' : 'PASS'} spoken aloud: ${spoke} (allowed ${k})`);
  const short = runs.filter((r) => r.lines.length < r.meta.total || r.end?.why !== 'done');
  console.log(`\n=== ${name}: ${lines.length} lines, marks ${allPass ? 'PASS' : 'FAIL'}${short.length ? ` (INCOMPLETE: ${short.map((r) => `${r.label} ${r.lines.length}/${r.meta.total} end=${r.end?.why ?? 'none'}`).join(', ')})` : ''}`);
  out.forEach((s) => console.log(s));
  const fill = of('N').filter((l) => filler.has(l.id)); console.log(`fillers with no call (counted only): ${fill.filter((l) => !l.calls.length).length}/${fill.length}`);
  const cut = lines.filter((l) => l.cutAt != null); if (cut.length) console.log('cut lines (apart):', cut.map((l) => `${l.id}=${OK[l.kind](l) ? 'called' : 'lost'}`).join(' '));
  for (const [kind, want] of [['P', 'continues'], ['S', 'new']]) {
    const set = of(kind); if (!set.length) continue;
    const got = set.map((l) => ({ id: l.id, r: second(l)[0]?.advice?.relation ?? 'no-call' }));
    console.log(`${kind}: 2+ question calls ${set.filter((l) => q(l).length >= 2).length}/${set.length}; second-half relation=${want} ${got.filter((g) => g.r === want).length}/${set.length}; other ${got.filter((g) => g.r !== want).map((g) => `${g.id}:${g.r}`).join(' ') || '-'}`);
  }
  const tab = {}; for (const l of lines) for (const c of l.calls) { const key = `${l.kind} ${c.kind} ${c.advice?.status ?? '-'}/${c.advice?.relation ?? '-'}`; tab[key] = (tab[key] ?? 0) + 1; }
  console.log('advice (kind call status/relation n):', Object.entries(tab).sort().map(([a, n]) => `${a}=${n}`).join('; ') || '-');
  const d = lines.flatMap((l) => l.calls).map((c) => c.delay), dd = d.filter((x) => x !== undefined);
  console.log(`call delay after voice stop ms: p50 ${pct(dd, .5)} p90 ${pct(dd, .9)} max ${pct(dd, 1)} n=${dd.length}; calls with no stop ${d.length - dd.length}`);
  console.log(`sessions opened: ${ev.filter((e) => e.k === 'log' && /session connect/.test(e.x)).length}; refresh-rule reopens ${ev.filter((e) => e.k === 'refresh').length}`);
  for (const [g, f] of [['noise', (l) => l.noise], ['clean', (l) => !l.noise], ['voice0', (l) => l.voice === 0], ['voice1', (l) => l.voice === 1]]) {
    const set = whole.filter(f); console.log(`${g}: correct ${set.filter((l) => OK[l.kind](l)).length}/${set.length} (${set.length ? (100 * set.filter((l) => OK[l.kind](l)).length / set.length).toFixed(1) : '-'}%), mean call delay ${mean(set.flatMap((l) => l.calls).map((c) => c.delay).filter((x) => x !== undefined))} ms`);
  }
}
const runs = labels.map(read);
for (const r of runs) score(r.label, [r]);
if (runs.length > 1) score('pooled', runs);
