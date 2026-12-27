// Hold-cost census + paragraph structure of hits. Prints counts and ids only, never answer text.
const fs = require('fs'), path = require('path');
const LEAD = /^[\s*#>_`"'-]+/;
const P = {
  meta_subject: /^(?:the )?(?:user|interviewer)(?:'s)?(?:\s+[\w,]+){0,3}?\s+(?:is (?:asking|looking for|requesting|testing|probing|wondering)|asks|asked|wants|wanted|needs|would like)\b/i,
  meta_thinking: /^(?:the current )?thinking\b\s*(?:\.\.\.|…|:|reveals|process)/i,
  error_object: /^(?:json\s*)?[{[]\s*"(?:error|code|status)"\s*:/i,
};
const TRIG = ['the user', 'the interviewer', 'user', 'interviewer', 'thinking', 'the current thinking', '{', '[', 'json'];
const hit = (h) => Object.keys(P).find((k) => P[k].test(h)) || null;
// chars that must be buffered before release: 0 if the head cannot start with a trigger, else up to the first sentence end/newline after the trigger, capped
const HOLD_MAX = 160;
function holdChars(h) {
  const low = h.toLowerCase();
  const t = TRIG.find((w) => low.startsWith(w) && (w.length === 1 || !/[a-z]/.test(low[w.length] || ' ')));
  if (!t) return 0;
  const rest = h.slice(t.length); const m = rest.search(/[.?!\n:]/);
  return Math.min(HOLD_MAX, m < 0 ? HOLD_MAX : t.length + m + 1);
}
const recs = [];
const add = (tag, id, s) => recs.push({ tag, id, s: String(s || '') });
const [q4a, q4b, runs] = process.argv.slice(2);
for (const dir of [q4a, q4b]) for (const f of fs.readdirSync(dir).filter((f) => /\.json$/.test(f) && !/^(s0|s1|fstar|gate|calibration|probes)/.test(f))) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; } for (const r of j.records || []) add(path.basename(dir) + '/' + f, r.id, r.spoken);
}
for (const run of fs.readdirSync(runs)) { const d = path.join(runs, run); if (!fs.statSync(d).isDirectory()) continue;
  for (const f of fs.readdirSync(d).filter((f) => /^interview60\.answers\.gemini.*\.json$/.test(f) && !f.includes('.stale-'))) {
    let j; try { j = JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { continue; } for (const [id, r] of Object.entries(j)) if (r && typeof r === 'object') add('gem', id, r.spoken);
  } }
let held = 0, heldHits = 0; const holdDist = []; const byTrig = {};
for (const r of recs) {
  const h = r.s.replace(LEAD, '').slice(0, 400); const k = hit(h); const c = holdChars(h);
  if (c > 0 && !k) { held++; holdDist.push(c); const t = TRIG.find((w) => h.toLowerCase().startsWith(w)); byTrig[t] = (byTrig[t] || 0) + 1; }
  if (k) {
    heldHits++;
    const paras = r.s.replace(LEAD, '').split(/\n\s*\n/).filter((p) => p.trim());
    const next = paras.slice(1).map((p) => hit(p.replace(LEAD, '')) ? 'T' : 'c').join('');
    console.log(`HIT ${r.tag} ${r.id} ${k} paragraphs=${paras.length} laterParaTrips=${next || '-'} firstParaChars=${paras[0].length}`);
  }
}
holdDist.sort((a, b) => a - b);
const pct = (p) => holdDist.length ? holdDist[Math.min(holdDist.length - 1, Math.floor(p * holdDist.length))] : 0;
console.log(`answers ${recs.length} hits ${heldHits} clean-but-held ${held} (${(100 * held / recs.length).toFixed(2)}%) holdChars p50 ${pct(0.5)} p90 ${pct(0.9)} max ${holdDist.at(-1) || 0} byTrigger ${JSON.stringify(byTrig)}`);
