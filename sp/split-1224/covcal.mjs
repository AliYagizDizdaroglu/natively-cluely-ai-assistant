// calibration of the text check: per two-part item, share of the first and second half's 3-word runs and 5+-letter words found in the joined call's question field. Numbers only.
import fs from 'node:fs'; import { K1, K2 } from './items.mjs';
const tok = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const tri = (h, q) => { const a = tok(h), Q = ` ${tok(q).join(' ')} `; let n = 0, hit = 0; for (let i = 0; i + 3 <= a.length; i++) { n++; if (Q.includes(` ${a.slice(i, i + 3).join(' ')} `)) hit++; } return n ? hit / n : 1; };
const wd = (h, q) => { const W = [...new Set(tok(h).filter((w) => w.length >= 5))], Q = new Set(tok(q)); return W.length ? W.filter((w) => Q.has(w)).length / W.length : 1; };
for (const f of fs.readdirSync('raw').filter((f) => /^B-p[1-4]\.json$/.test(f))) for (const i of JSON.parse(fs.readFileSync('raw/' + f)).items) { if (!/^[UC]/.test(i.id)) continue; const n = +i.id.slice(1) - 1, h = i.id[0] === 'U' ? K1[n].split('|') : K2[n]; const q = i.ev.filter((e) => e.k === 'tool' && e.name !== 'not_a_question').at(-1).args.question;
  process.stdout.write(`${i.id} tri ${tri(h[0], q).toFixed(2)}/${tri(h[1], q).toFixed(2)} wd ${wd(h[0], q).toFixed(2)}/${wd(h[1], q).toFixed(2)} len ${tok(q).length}/${tok(h.join(' ')).length}; `); } console.log();
