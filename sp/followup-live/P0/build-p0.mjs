// P0 input builder: reproduces the aplus-coverage derivation (12 runs = all router runs up to 2026-10-26), emits ITEMS.md + KEY.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
const out = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/followup-live/P0';
const CUTOFF = '2026-10-27'; // the brief (written 10-26) predates the 10-27 run
const key = {}, itemsOut = [];
let nfu = 0, runs = 0;
for (const name of fs.readdirSync(root).sort()) {
  if (name >= CUTOFF) continue;
  const d = path.join(root, name);
  const tlf = path.join(d, 'interview60.timeline.json'), logf = path.join(d, 'natively_debug.log');
  if (!fs.existsSync(tlf) || !fs.existsSync(logf)) continue;
  const all = fs.readFileSync(logf, 'utf8').split('\n');
  const lines = all.filter((l) => /\[Router\] turn=\d+ route=/.test(l) && !/ reason=(dup|unpaired) /.test(l) && /q_at=/.test(l));
  if (!lines.length) continue;
  runs++;
  const g = (l, k) => (l.match(new RegExp(' ' + k + '=(\\S+)')) || [])[1];
  // detected text: the "[Main] dispatch: answer ... question=" line just before "[Router] dispatch turn=N ... q_at=Q"
  const detected = new Map(); // q_at -> text
  for (let i = 0; i < all.length; i++) {
    if (!/\[Router\] dispatch turn=\d+ /.test(all[i])) continue;
    const qa = g(all[i], 'q_at');
    for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
      const m = all[j].match(/\[Main\] dispatch: answer .*? question="(.*)"\s*$/);
      if (m) { detected.set(qa, m[1]); break; }
    }
  }
  
  const tl = JSON.parse(fs.readFileSync(tlf, 'utf8'));
  const items = tl.items.slice().sort((a, b) => a.playedAt - b.playedAt);
  const byId = new Map();
  for (const l of lines) {
    const qAt = Number(g(l, 'q_at'));
    let it = null;
    for (const x of items) if (x.playedAt - 1500 <= qAt) it = x;
    if (it && !byId.has(it.id)) byId.set(it.id, { route: g(l, 'route'), reason: g(l, 'reason'), shown: g(l, 'shown'), q_at: g(l, 'q_at') });
  }

  for (const it of items) {
    if (it.level !== 'followup' || !it.chain) continue;
    const r = byId.get(it.id); if (!r) continue;
    nfu++;
    const p = byId.get(it.chain);
    if (p?.shown !== 'live') continue;
    const id = `${name}#${it.id}`;
    const fq = detected.get(r.q_at), pq = detected.get(p.q_at);
    if (fq == null || pq == null) throw new Error(`no detected text for ${id}`);
    key[id] = { run: name, turn: it.id, parent_turn: it.chain, route: `${r.route}/${r.reason}`, shown: r.shown, already_shown_live: r.shown === 'live' };
    itemsOut.push({ id, fq, pq });
  }
}
// opaque id: turn names (EF/EH/RH...) and run order would hint the class, so the labeller sees F+sha256(run#turn)[0:6], sorted by it
for (const x of itemsOut) { x.sid = 'F' + crypto.createHash('sha256').update(x.id).digest('hex').slice(0, 6); key[x.id].opaque_id = x.sid; }
itemsOut.sort((a, b) => (a.sid < b.sid ? -1 : 1));
console.log({ runs, followups: nfu, parentLive: itemsOut.length });
const tally = {}; for (const v of Object.values(key)) tally[v.route] = (tally[v.route] || 0) + 1;
console.log(tally, 'already_shown_live', Object.values(key).filter((v) => v.already_shown_live).length);
let md = '# P0 items (detected question text only)\n\nFor each item: the PARENT question and the FOLLOW-UP question, as the app detected them.\n\n';
for (const x of itemsOut) md += `## ${x.sid}\n- PARENT: ${x.pq}\n- FOLLOW-UP: ${x.fq}\n\n`;
fs.writeFileSync(path.join(out, 'ITEMS.md'), md);
const ks = {}; for (const x of itemsOut) ks[x.sid] = { id: x.id, ...key[x.id] };
fs.writeFileSync(path.join(out, 'KEY.json'), JSON.stringify(ks, null, 1));
