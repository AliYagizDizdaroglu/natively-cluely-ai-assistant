// Throwaway calibration (item 2, n5-1216): replay interviewer STT finals from past flight logs through the
// degraded-detector admit rule. Prints counts, run ids and roster ids only: never question or answer text.
// usage: node groqdown-calib.cjs <wt-n5 dir> <MAIN dir> <n4-1215 dir>   [RULE=old|new]
const fs = require('fs'), path = require('path');
const WT = process.argv[2], MAIN = process.argv[3], N4 = process.argv[4];
const esbuild = require(path.join(WT, 'node_modules/esbuild'));
const RULE = process.env.RULE || 'new';
const out = path.join(__dirname, '_router.cjs');
esbuild.buildSync({ entryPoints: [path.join(WT, 'electron/audio/GeminiLiveRouter.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, external: ['@google/genai'], logLevel: 'silent' });
const R = require(out);
// ---- the roster: id -> {q, class}; never printed
const roster = {};
const G = path.join(MAIN, 'electron/test/golden');
for (const f of fs.readdirSync(G).filter((f) => /\.json$/.test(f))) {
  try { for (const x of Object.values(JSON.parse(fs.readFileSync(path.join(G, f), 'utf8')))) if (x && x.id && typeof x.q === 'string') roster[x.id] = { q: x.q, cls: x.class || x.route || '?' }; } catch {}
}
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const byNorm = new Map(Object.entries(roster).map(([id, r]) => [norm(r.q), id]));
// ---- prototype rule (mirrors the planned TS)
const normalizeQuestionText = (t) => t.replace(/[.…]+/g, ' ').replace(/\s+/g, ' ').trim();
const nWords = (t) => t.trim().split(/\s+/).filter(Boolean).length;
const TRAILING_CLOSERS = /[")\]'’”»›]+$/;
const QUESTION_WORDS = new Set(['what','why','how','when','where','which','who','whom','whose','would','could','should','can','tell','describe','explain','walk','compare']);
const looksLikeQuestion = (text) => { const t = normalizeQuestionText(text); if (!t) return false; if (/[?？]$/.test(t.replace(TRAILING_CLOSERS, ''))) return true; return QUESTION_WORDS.has((t.split(/\s+/)[0] || '').toLowerCase().replace(/[^a-z]/g, '')); };
const FILLER = /^(?:(?:okay|ok|alright|right|sure|so|well|yeah|yes|now|next|great|good|cool|i see|got it)\s+)+/;
const flat = (t) => t.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim().replace(FILLER, '');
const CODING = /^(?:(?:can|could|would|will) you |please |let'?s |i(?:'d| would) like you to |i want you to )?(?:write|implement|code up)\b/;
const looksLikeCodingRequest = (t) => CODING.test(flat(t));
const TAGS = new Set(['makes sense','make sense','sound good','sounds good','any questions','ready','you know','got it','clear','with me','you with me','all good','is that clear','agreed','correct','fair','understood','done','finished','thoughts','still there']);
const isDegradedTagQuestion = (t) => TAGS.has(flat(t));
function admit(text, sinceChipMs) {
  if (RULE === 'old') return (nWords(text) < 4 || !looksLikeQuestion(text)) ? null : 'shape';
  const w = nWords(text), coding = looksLikeCodingRequest(text);
  if (w >= 4) return looksLikeQuestion(text) ? 'shape' : coding ? 'coding' : null;
  if (w >= 2 && coding) return 'coding';
  if (!/[?？]$/.test(text.replace(TRAILING_CLOSERS, ''))) return null;
  if (isDegradedTagQuestion(text)) return null;
  if (R.hasQuestionSubstance(text)) return 'short';
  const bare = text.replace(TRAILING_CLOSERS, '').replace(/？$/, '?');
  if (R.isFollowUpQuestion(bare) && sinceChipMs !== null && sinceChipMs <= R.FOLLOWUP_CAP_MS) return 'follow-up';
  return null;
}
// ---- known answers of the script itself (run first)
const KA = [
  ['Makes sense?', null], ['Any questions?', null], ['Sound good?', null], ['Okay, makes sense?', null], ['So, ready?', null],
  ['Okay?', null], ['Right?', null], ['Hmm?', null],
  ['Write a function that reverses a linked list.', 'coding'], ['Can you implement an LRU cache?', 'shape'], ['Implement quicksort.', 'coding'],
  ['What is overfitting?', 'short'],
];
if (RULE === 'new') {
  for (const [t, want] of KA) { const got = admit(normalizeQuestionText(t), null), ok = want === null ? got === null : (want === 'coding' ? got === 'coding' : !!got); console.log(`known-answer ${ok ? 'OK ' : 'BAD'} ${t.length}ch want=${want} got=${got}`); if (!ok) process.exitCode = 1; }
  console.log(`known-answer follow-up: within=${admit('Why?', 1000)} none=${admit('Why?', null)} pastcap=${admit('Why?', R.FOLLOWUP_CAP_MS + 1)}`);
}
// ---- logs
const logs = [];
for (const d of fs.readdirSync(path.join(G, 'interview60.runs'))) { const p = path.join(G, 'interview60.runs', d, 'natively_debug.log'); if (fs.existsSync(p)) logs.push([d, p]); }
for (const f of fs.readdirSync(N4).filter((f) => /natively_debug\.log\.1$/.test(f))) logs.push(['n4-' + f.split('-')[0], path.join(N4, f)]);
const ts = (l) => { const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /.exec(l); return m ? Date.parse(m[1]) : null; };
const tot = { runsWithFinals: 0, finals: 0, short: 0, admittedShort: 0, deniedTag: 0, codingAdm: 0, codingAdmNonRoster: 0, codingAdmRosterNonCoding: 0, shapeAdmLong: 0 };
let codNew = 0, codRe = 0, codShort = 0; let codPrefix = 0; const rp = new Set(Object.values(roster).map((r) => norm(r.q).split(" ").slice(0, 4).join(" "))); let contained = 0; const FW = {}; const rosterAdm = {}, rosterShortSeen = {}, nonRosterShort = [], codingRows = [], perRun = [], hist = {};
for (const [name, p] of logs) {
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
  const recent = []; let lastChip = null, n = 0, admS = 0, den = 0, shortN = 0, cod = 0;
  lines.forEach((l, i) => {
    const t = ts(l); if (t === null) return;
    if (/\[QuestionDetector\] chip emitted/.test(l)) lastChip = t;
    const m = /Transcript event .{1,4}isFinal=true, text="(.*)"\s*$/.exec(l); if (!m) return;
    const text = normalizeQuestionText(m[1]); if (!text) return;
    n++; tot.finals++;
    const w = nWords(text), since = lastChip === null ? null : t - lastChip;
    const rule = admit(text, since), id = byNorm.get(norm(text)); const pushRecent = () => { recent.push({ t, n: norm(text) }); };
    if (w < 4) {
      shortN++; tot.short++;
      if (id) rosterShortSeen[id] = (rosterShortSeen[id] || 0) + 1;
      if (rule) { admS++; tot.admittedShort++; hist[rule] = (hist[rule] || 0) + 1; if (id) rosterAdm[id] = (rosterAdm[id] || 0) + 1; else { const nt = norm(text); if (recent.some((r) => t - r.t <= 20000 && r.n.includes(nt))) contained++; nonRosterShort.push(`${name}:L${i + 1}:w${w}:${rule}`); const k = (text.split(/s+/)[0] || "").toLowerCase().replace(/[^a-z']/g, "") + "/" + w + "w/" + rule; FW[k] = (FW[k] || 0) + 1; } if (rule === 'follow-up' || rule === 'short') lastChip = t; }
      else if (/[?？]$/.test(text.replace(TRAILING_CLOSERS, '')) && isDegradedTagQuestion(text)) { den++; tot.deniedTag++; }
    }
    if (RULE === 'new' && w >= 2 && looksLikeCodingRequest(text)) {
      cod++; tot.codingAdm++; if (nWords(text) < 4) codShort++; if (looksLikeQuestion(text) && nWords(text) >= 4) codRe++; else codNew++;
      if (!id) { tot.codingAdmNonRoster++; if (rp.has(norm(text).split(" ").slice(0, 4).join(" "))) codPrefix++; codingRows.push(`${name}:L${i + 1}:w${w}`); }
      else if (!/cod/i.test(roster[id].cls)) { tot.codingAdmRosterNonCoding++; codingRows.push(`${name}:L${i + 1}:roster=${id}:class=${roster[id].cls}`); }
    }
    if (w >= 4 && rule === 'shape') tot.shapeAdmLong++;
    pushRecent();
  });
  if (n) { tot.runsWithFinals++; perRun.push(`${name} | finals=${n} | short=${shortN} | admittedShort=${admS} | deniedTag=${den} | codingOpener=${cod}`); }
}
console.log(`RULE=${RULE} logs=${logs.length}`);
console.log('run | finals | <4-word finals | admitted <4 | denied by tag list | coding-opener finals');
perRun.forEach((r) => console.log(r));
console.log('TOTAL', JSON.stringify(tot));
console.log('admitted <4-word by rule', JSON.stringify(hist));
console.log('roster ids seen as <4-word finals', JSON.stringify(rosterShortSeen));
console.log('roster ids ADMITTED', JSON.stringify(rosterAdm));
console.log('non-roster admitted <4-word (run:line:words:rule)', nonRosterShort.length); nonRosterShort.slice(0, 60).forEach((x) => console.log('  ' + x));
console.log('coding-opener finals not coding in roster / not in roster', codingRows.length); codingRows.slice(0, 60).forEach((x) => console.log('  ' + x));

console.log('first-word/len/rule histogram of non-roster admitted', JSON.stringify(Object.entries(FW).sort((a,b)=>b[1]-a[1]).slice(0,45)));
console.log('non-roster admitted <4-word whose text is contained in an earlier final within 20 s (ChipDeduper containment would absorb):', contained, 'of', nonRosterShort.length, 'in', tot.runsWithFinals, 'runs');
console.log('coding-opener non-roster finals whose first 4 words match a roster question:', codPrefix, 'of', tot.codingAdmNonRoster);
console.log('coding-opener finals: newly admitted (old rule dropped them):', codNew, ' already admitted by old rule (intent only changes to coding):', codRe, ' of which 2-3 words:', codShort);
