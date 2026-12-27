// THROWAWAY scorer for the spike. Ids and counts only on stdout (answer texts go only to live-pairs-for-review.md via --pairs).
// node score-spike.mjs ARM1:REP ARM2:REP ...   (pairs are compared rep by rep: B0:1 T:1 B0:2 T:2)
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const KIT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/routing';
const DIR = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/answer-first/spike-live';
const C = await import(pathToFileURL(`${KIT}/common.mjs`).href);
const { classifyItem, deciderText } = await import(pathToFileURL(`${KIT}/classify.mjs`).href);
const R = C.routeReader();
const roster = await C.loadRoster('live40');
const keyOf = Object.fromEntries(roster.map((i) => [i.id, i.key]));
const { LIVE40 } = await import(pathToFileURL('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/live40.questions.mjs').href);
const Q = Object.fromEntries(LIVE40.map((i) => [i.id, i.q]));

// ---- metric (a): restating opener
const STOP = new Set('what when where which while whose whom does did doing have has had been being were with this that these those they them their there then than from into about over under would could should will shall your yours you can how why who is are was the and for not but any all out one two use used using also just like more most some such very each other between difference'.split(' '));
export const content = (s) => (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.replace(/s$/, ''));
export const firstSentence = (t) => { const m = t.trim().match(/^[\s\S]*?[.!?](?=\s|$)/); return (m ? m[0] : t).trim(); };
export function restates(question, answer) {
  const qw = [...new Set(content(question))];
  if (!qw.length) return { restate: false, share: 0, why: 'noq' };
  const fs1 = firstSentence(answer), aw = new Set(content(fs1));
  const share = qw.filter((w) => aw.has(w)).length / qw.length;
  const to = /^to\s+[a-z]+/i.test(answer.trim());
  return { restate: share >= 0.6 || to, share, to };
}
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const p90 = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)]; };
const wc = (t) => (t.match(/\S+/g) ?? []).length;

if (process.argv.includes('--calibrate')) {
  const c1 = restates('How do I undo my last commit in Git but keep my changes?', 'To undo your last commit in Git while keeping your changes, you can use the command git reset --soft HEAD~1.');
  const c2 = restates('How do I undo my last commit in Git but keep my changes?', 'Run git reset --soft HEAD~1, which moves the branch back one commit and leaves your changes staged.');
  console.log('CAL restating case ->', JSON.stringify(c1), 'expect restate=true');
  console.log('CAL answer-first case ->', JSON.stringify(c2), 'expect restate=false');
  process.exit(0);
}

const load = (arm, rep) => JSON.parse(fs.readFileSync(`${DIR}/runs/${arm}-r${rep}.json`, 'utf8'));
export function analyse(run) {
  const per = {};
  for (const it of run.items) {
    const ev = it.events ?? [];
    const cls = classifyItem(ev, R);
    const text = deciderText(ev, R).trim();
    const firstTx = ev.find((e) => e.kind === 'outputTx')?.t ?? null;
    per[it.id] = { cls: cls.cls, fw: cls.fw, garbled: cls.garbled, text, words: wc(text), firstTx, ...(cls.cls === 'EASY' ? restates(Q[it.id], text) : {}) };
  }
  return per;
}
const args = process.argv.slice(2).filter((a) => /^\w+:\d$/.test(a));
const res = {};
for (const a of args) { const [arm, rep] = a.split(':'); res[a] = analyse(load(arm, rep)); }
const row = (label, per) => {
  const ids = Object.keys(per), easy = ids.filter((i) => per[i].cls === 'EASY');
  const rs = easy.filter((i) => per[i].restate);
  const hardEasy = ids.filter((i) => keyOf[i] === 'HARD' && per[i].cls === 'EASY');
  const easyHard = ids.filter((i) => keyOf[i] === 'EASY' && per[i].cls === 'HARD');
  const other = (c) => ids.filter((i) => per[i].cls === c);
  const garbled = ids.filter((i) => per[i].garbled);
  const w = easy.map((i) => per[i].words);
  const lat = ids.map((i) => per[i].firstTx).filter((x) => x !== null);
  const latE = easy.map((i) => per[i].firstTx).filter((x) => x !== null);
  console.log(`${label}: easy-routed ${easy.length}; restating ${rs.length}/${easy.length} (${rs.map((i) => i).join(',')}); words med ${median(w)} p90 ${p90(w)}; HARD->EASY ${hardEasy.length} [${hardEasy}]; EASY->HARD ${easyHard.length} [${easyHard}]; garbled [${garbled}]; LATE [${other('LATE')}]; NONE [${other('NONE')}]; firstText ms med all ${median(lat)} easy ${median(latE)}`);
};
for (const k of Object.keys(res)) row(k, res[k]);
// (e) items easy in both arms, per rep
for (const rep of ['1', '2']) {
  for (const t of ['T', 'T2']) {
    const b = res[`B0:${rep}`], x = res[`${t}:${rep}`]; if (!b || !x) continue;
    const both = Object.keys(b).filter((i) => b[i].cls === 'EASY' && x[i]?.cls === 'EASY');
    const rb = both.filter((i) => b[i].restate), rx = both.filter((i) => x[i].restate);
    console.log(`BOTH-EASY rep${rep} B0 vs ${t}: n=${both.length}; B0 restating ${rb.length} [${rb}]; ${t} restating ${rx.length} [${rx}]; words med B0 ${median(both.map((i) => b[i].words))} ${t} ${median(both.map((i) => x[i].words))}`);
  }
}
if (process.argv.includes('--pairs')) {
  const arm = process.argv[process.argv.indexOf('--pairs') + 1] || 'T';
  const b = res['B0:1'], x = res[`${arm}:1`];
  const both = Object.keys(b).filter((i) => b[i].cls === 'EASY' && x[i]?.cls === 'EASY');
  // prefer pairs where B0 restates, then the rest; the git item if present
  const order = [...both.filter((i) => /git/i.test(Q[i])), ...both.filter((i) => b[i].restate && !/git/i.test(Q[i])), ...both.filter((i) => !b[i].restate && !/git/i.test(Q[i]))].slice(0, 6);
  let md = `# Live answer pairs for review (lab-only, never committed)\n\nSame easy items, rep 1; B0 = today's instruction, ${arm} = answer-first wording.\n\n`;
  for (const i of order) md += `## ${i}\nQuestion: ${Q[i]}\n\nB0 (${b[i].words}w, restates=${b[i].restate}): ${b[i].text}\n\n${arm} (${x[i].words}w, restates=${x[i].restate}): ${x[i].text}\n\n`;
  fs.writeFileSync(`${DIR}/live-pairs-for-review.md`, md);
  console.log('pairs written:', order.join(','));
}
