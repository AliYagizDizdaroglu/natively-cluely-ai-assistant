// Throwaway: mock2.html — today's card vs "cues on top + one sentence per line" for 4 items (labeler.json).
import fs from 'node:fs';
const P = JSON.parse(fs.readFileSync(new URL('./labeler.json', import.meta.url), 'utf8'));
const pick = [['RH07', 'pipeline'], ['RH03', 'pipeline'], ['RE08', 'live'], ['RE16', 'live']];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>');
const sentences = (t) => t.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9`"(])/);
const card = (b) => `<div class="card"><div class="lbl">Say this</div>${b}</div>`;
const rows = pick.map(([id, path]) => { const x = P.find((p) => p.id === id && p.path === path); if (!x) return ''; const full = `${x.headline} ${x.rest}`.trim();
  const cues = (x.cues ?? []).map((c) => `<div class="cue"><span class="n">${esc(c.split('|')[0])}</span>${esc(c.split('|').slice(1).join('|').trim())}</div>`).join('');
  return `<section><h3>${x.id} · ${x.path} · labeler ${x.ms} ms after the answer</h3><p class="q">Q: ${esc(x.question)}</p><div class="pair">
  <div><div class="tag">Today</div>${card(`<p class="plain">${esc(full)}</p>`)}</div>
  <div><div class="tag">Cues on top + one sentence per line</div>${card(`<div class="cues">${cues}</div>${sentences(full).map((s) => `<p class="line">${esc(s)}</p>`).join('')}`)}</div></div></section>`; }).join('\n');
fs.writeFileSync(new URL('./mock2.html', import.meta.url), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cue mock</title><style>
:root{--bg:#0b0f14;--card:#141a22;--line:#243041;--txt:#e5ebf2;--dim:#8b98a8;--accent:#34d399}
body{background:var(--bg);color:var(--txt);font:14px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:16px}
h1{font-size:18px;margin:0 0 4px}.sub{color:var(--dim);margin:0 0 20px}section{margin:0 0 28px}
h3{font-size:12px;color:var(--dim);font-weight:600;text-transform:uppercase;letter-spacing:.04em;margin:0 0 4px}.q{margin:0 0 10px;color:#cbd5e1}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:720px){.pair{grid-template-columns:1fr}}.tag{font-size:11px;color:var(--dim);margin:0 0 4px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px}.lbl{color:var(--accent);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:8px}
.plain{margin:0}.cues{margin:0 0 10px;padding:0 0 8px;border-bottom:1px solid var(--line)}.cue{font-weight:700;font-size:15px;line-height:1.5}
.n{display:inline-block;min-width:1.4em;color:var(--accent)}.line{margin:0 0 4px;font-size:13px;color:#c7d0dc}code{background:#0f172a;padding:0 4px;border-radius:4px;font-size:12.5px}
</style></head><body><h1>Cue mock (throwaway spike)</h1><p class="sub">Same answer text both sides; cues are written by a fast model after the answer appears.</p>${rows}</body></html>`);
console.log('mock2.html written');
