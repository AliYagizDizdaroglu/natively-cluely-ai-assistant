// Dedupe every flight's verbal-diag.log + natively_debug.log (copies are cumulative) and count filter firings. Ids/counts only.
import fs from 'fs'; import path from 'path';
const roots = process.argv.slice(2);
const diag = new Set(), dbg = new Set();
for (const r of roots) for (const d of fs.readdirSync(r)) {
  const p = path.join(r, d); if (!fs.statSync(p).isDirectory()) continue;
  for (const [f, set] of [['verbal-diag.log', diag], ['natively_debug.log', dbg]]) {
    const fp = path.join(p, f); if (!fs.existsSync(fp)) continue;
    for (const l of fs.readFileSync(fp, 'utf8').split('\n')) if (/^\[\d{4}-/.test(l) || /^\d{4}-\d\d-\d\dT/.test(l)) set.add(l);
  }
}
const c = (set, re) => [...set].filter(l => re.test(l)).length;
const D = [...diag].map(l => l.slice(0, 13)).sort();
console.log('diag lines', diag.size, 'from', D[0], 'to', D[D.length - 1]);
const rows = {
  answers_word_budget: c(diag, /\] word budget: words=/),
  word_cut_yes: c(diag, /\] word budget: .*cut=yes/),
  list_marker: c(diag, /\] LIST_MARKER: /),
  hard_drop: c(diag, /\] HARD_DROP/),
  rewrite_preamble: c(diag, /\] rewrite( \(streaming\))?: "/),
  rewrite_skip_dangler: c(diag, /\] rewrite: SKIP/),
  guard_pass: c(diag, /\] guard: pass/),
  guard_trip_all: c(diag, /\] guard: trip/),
  guard_trip_drill_0c: c(diag, /\] guard: trip .*head=0c held=0ms/),
  code_fence_warn: c(dbg, /code fence suppressed/),
  offers_before_answer_warn: c(dbg, /offers block before the spoken answer/),
};
for (const [k, v] of Object.entries(rows)) console.log(k.padEnd(28), v);
