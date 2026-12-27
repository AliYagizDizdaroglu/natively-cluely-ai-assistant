import fs from 'node:fs';
const D = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/live-misses/';
const d = JSON.parse(fs.readFileSync(D + 'data.json', 'utf8'));
const cls = (id) => (id.startsWith('RE') ? 'RE easy' : id.startsWith('RH') ? 'RH hard' : id.startsWith('EF') ? 'EF follow-up' : id);
const norm = d.filter((f) => !f.drill).sort((a, b) => a.run.localeCompare(b.run));
const drills = d.filter((f) => f.drill);
const last8 = norm.slice(-8);
const tab = (fs_) => {
  let s = '| flight | reported | filtered | silent | total | Groq-only saves | Groq chips | missed ids |\n|---|---|---|---|---|---|---|---|\n';
  for (const f of fs_) {
    const c = { reported: 0, filtered: 0, silent: 0 }; f.rows.forEach((r) => c[r.status]++);
    const miss = f.rows.filter((r) => r.status !== 'reported');
    s += `| ${f.run} | ${c.reported} | ${c.filtered} | ${c.silent} | ${f.rows.length} | ${miss.filter((r) => r.groq).length} of ${miss.length} | ${f.rows.filter((r) => r.groq).length} | ${miss.map((r) => r.id + (r.status === 'filtered' ? '(f)' : '(s)')).join(' ') || '-'} |\n`;
  }
  return s;
};
const agg = (set) => {
  const m = {};
  for (const f of set) for (const r of f.rows) if (r.status !== 'reported') { (m[r.id] ??= { id: r.id, level: r.level, words: r.words, cwords: r.cwords, filtered: 0, silent: 0, groq: 0, fragCw: [] }); const x = m[r.id]; x[r.status]++; if (r.groq) x.groq++; x.fragCw.push(...r.fragCw); }
  return Object.values(m).sort((a, b) => b.filtered + b.silent - a.filtered - a.silent);
};
const idTab = (set) => {
  const a = agg(set); let s = '| id | class | words | content words | filtered | silent | Groq caught | flights |\n|---|---|---|---|---|---|---|---|\n';
  for (const x of a) s += `| ${x.id} | ${cls(x.id)} | ${x.words} | ${x.cwords} | ${x.filtered} | ${x.silent} | ${x.groq} | ${x.filtered + x.silent} of ${set.length} |\n`;
  return s;
};
const tot = (set) => { let rep = 0, fil = 0, sil = 0, gs = 0; for (const f of set) for (const r of f.rows) { if (r.status === 'reported') rep++; else { r.status === 'filtered' ? fil++ : sil++; if (r.groq) gs++; } } return { rep, fil, sil, gs, n: set.reduce((a, f) => a + f.rows.length, 0) }; };
const t8 = tot(last8), tA = tot(norm), tD = tot(drills);
const byClass = (set) => { const c = {}; for (const f of set) for (const r of f.rows) { const k = cls(r.id); c[k] ??= { n: 0, miss: 0 }; c[k].n++; if (r.status !== 'reported') c[k].miss++; } return c; };
const byLen = (set) => { const b = { '1-5': [0, 0], '6-10': [0, 0], '11-15': [0, 0], '16+': [0, 0] }; for (const f of set) for (const r of f.rows) { const k = r.words <= 5 ? '1-5' : r.words <= 10 ? '6-10' : r.words <= 15 ? '11-15' : '16+'; b[k][0]++; if (r.status !== 'reported') b[k][1]++; } return b; };
// 1-content-word rule: every filtered miss whose logged fragment had >=1 content word would pass the 1-word rule
const rule = (set) => { let fixed = 0, fil = 0, sil = 0; for (const f of set) for (const r of f.rows) { if (r.status === 'filtered') { fil++; if (r.fragCw.some((n) => n >= 1)) fixed++; } else if (r.status === 'silent') sil++; } return { fil, fixed, sil }; };
const r8 = rule(last8), rA = rule(norm);
const pct = (a, b) => (100 * a / b).toFixed(1) + '%';
let md = `# Live ear misses across recent hands-free flights

## Verdict

- Live (primary ear) failed to report a roster question ${t8.fil + t8.sil} of ${t8.n} times in the last 8 normal flights (${pct(t8.fil + t8.sil, t8.n)}); ${tA.fil + tA.sil} of ${tA.n} across all ${norm.length} normal flights since 2026-11-02 (${pct(tA.fil + tA.sil, tA.n)}).
- The Groq/Deepgram detector caught ${t8.gs} of those ${t8.fil + t8.sil} in the last 8 (${tA.gs} of ${tA.fil + tA.sil} overall): no question was lost by both ears in any normal flight.
- Two repeat offenders, plus one outage: RE11 (filtered as a fragment, 3 words, 1 content word) and EF06 (silent). The rest is one 7-question silent tail in the 2026-11-30 flight (Live went quiet after a goAway reconnect) and one RH09 silent (2026-11-19).
- A 1-content-word rule would turn ${r8.fixed} of ${r8.fil + r8.sil} last-8 misses (${rA.fixed} of ${rA.fil + rA.sil} overall) into reports (all RE11, the filtered ones); the other ${r8.sil} (${rA.sil} overall) are truly silent and need another fix.

## Method

Harness: attrib.mjs in this folder (read-only). Per flight it reads the run folder's interview60.timeline.json (47 items, playedAt per clip) and natively_debug.log, and attributes each log event to the item whose play window [playedAt_i, playedAt_i+1) contains it (last item: +30 s). Live reported = a "[Main] Live question" (or "[LiveRouter] kept follow-up") line in the window; filtered = "[LiveRouter] ignored fragment" and no report; silent = no Live event; Groq = "[QuestionDetector] chip emitted" in the window. Run folders: MAIN interview60.runs, and the .claude/wt-guard, wt-llama, wt-integrate worktrees.
Calibration on a known case (2026-12-15 normal flight, n4-flight): the script gives RE11 filtered + Groq caught and nothing else missed, matching the known result. Second check: RE11 reported in 3 flights (11-21, 12-04, 12-13 16:56) turned out to be Live emitting a 4-word, 2-content-word variant of the same question, which passes the filter; in the filtered flights the fragment is always 3 words, 1 content word.
Excluded: ${drills.length} drill flights (Gemini made to fail), tallied separately below. Flights 2026-12-13 q4-1210 / f2-guard are normal flights run from the Qwen branches.

## Last 8 normal flights

${tab(last8)}
Totals: reported ${t8.rep}, filtered ${t8.fil}, silent ${t8.sil}, of ${t8.n}; Groq-only saves ${t8.gs}.

## All ${norm.length} normal flights since 2026-11-02

${tab(norm)}
Totals: reported ${tA.rep}, filtered ${tA.fil}, silent ${tA.sil}, of ${tA.n}; Groq-only saves ${tA.gs}.

## Ids Live missed (all normal flights)

${idTab(norm)}
Misses by class (misses / question-slots): ${Object.entries(byClass(norm)).map(([k, v]) => `${k} ${v.miss}/${v.n}`).join('; ')}.
Misses by question length in words (misses / slots): ${Object.entries(byLen(norm)).map(([k, v]) => `${k}: ${v[1]}/${v[0]}`).join('; ')}.
Same-set view, last 8 only:

${idTab(last8)}
## Do misses repeat?

Yes, on two ids. RE11 was filtered in ${agg(norm).find((x) => x.id === 'RE11').filtered} of ${norm.length} flights (the same 3-word fragment every time; it passes only when Live adds a word). EF06 was silent in ${agg(norm).find((x) => x.id === 'EF06').silent} of ${norm.length}. RH09 once (2026-11-19). The 2026-11-30 tail (RE17, EF07, RH18, RE18, RH20, RE19, RE20) is one event: after the goAway reconnect at about 974 s into the run, Live reported nothing for the rest of the roster (RE17 starts at 989 s); Groq caught all 7.

## 1-content-word rule vs truly silent

- Filtered by the fragment rule: ${rA.fil} (last 8: ${r8.fil}); each logged fragment has exactly 1 content word, so a rule of one content word would pass all ${rA.fixed} (last 8: ${r8.fixed}).
- Truly silent (no Live event of any kind): ${rA.sil} (last 8: ${r8.sil}); the rule changes nothing for these.
- Side effect to check before shipping the rule: it was introduced to stop "What is?"-type junk cards (0 content words); a 1-word rule still blocks 0-word fragments but would let one-topic-word fragments through. Not tested here.

## Drill flights (Gemini answering failed on purpose), for completeness

${tab(drills)}
Totals: reported ${tD.rep}, filtered ${tD.fil}, silent ${tD.sil}, of ${tD.n}. The 2026-12-15 n4-drill row shows 0 Groq saves for its 2 misses (RE11, EF06 both lost by both ears in that drill).

## Not shown

- Question text is deliberately not printed. Live "reported" means a report arrived in the window, not that it was the right question: up to 8 RH/EF items per flight (typically 1 to 5) have a Live text with under 40% content-word overlap with the scripted question (Live paraphrases follow-ups with added context); misattribution of a late report to the wrong window was not separately ruled out beyond that.
- Groq "caught" means a chip fired in the window, not that the chip text was correct.
- Reports that arrive after Groq already dispatched (dispatch: drop source=live reason=stale-mark) still count as Live reported; Live-first versus Groq-first latency is not measured here.
- 2026-11-02 and 2026-11-04 folders only exist for earlier builds; the filter code and Live prompt changed over this period, so flights are not one population.
- Duplicate-suppressed Live reports (isDuplicate) are silent in the log and so counted as silent.
- The 2026-11-30 cause (reconnect, then silence) is inferred from the log order, not proven.
`;
fs.writeFileSync(D + 'REPORT.md', md);
console.log(md.split('\n').slice(0, 12).join('\n'));
