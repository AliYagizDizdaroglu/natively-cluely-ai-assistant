// Throwaway: render mock.html — today's "Say this" card vs the headline card, for 4 probe items (picked by id below).
import fs from 'node:fs';
const P = JSON.parse(fs.readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));
const pick = [['RH03', 'pipeline'], ['EF01', 'pipeline'], ['RE08', 'live'], ['RE16', 'live']];
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/`([^`]+)`/g, '<code>$1</code>');
const card = (body) => `<div class="card"><div class="lbl">Say this</div>${body}</div>`;
const rows = pick.map(([id, path]) => { const x = P.find((p) => p.id === id && p.path === path); if (!x) return '';
  return `<section><h3>${x.id} · ${x.path} · headline ${x.hw} words of ${x.tw}</h3><p class="q">Q: ${esc(x.question)}</p>
  <div class="pair"><div><div class="tag">Today</div>${card(`<p class="plain">${esc(x.headline + ' ' + x.rest)}</p>`)}</div>
  <div><div class="tag">Headline</div>${card(`<p class="head">${esc(x.headline)}</p>${x.rest ? `<p class="rest">${esc(x.rest)}</p>` : ''}`)}</div></div></section>`; }).join('\n');
fs.writeFileSync(new URL('./mock.html', import.meta.url), `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Headline mock</title>
<style>
:root{--bg:#0b0f14;--card:#141a22;--line:#243041;--txt:#e5ebf2;--dim:#8b98a8;--accent:#34d399}
body{background:var(--bg);color:var(--txt);font:14px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:16px}
h1{font-size:18px;margin:0 0 4px} .sub{color:var(--dim);margin:0 0 20px}
section{margin:0 0 28px} h3{font-size:12px;color:var(--dim);font-weight:600;text-transform:uppercase;letter-spacing:.04em;margin:0 0 4px}
.q{margin:0 0 10px;color:#cbd5e1} .pair{display:grid;grid-template-columns:1fr 1fr;gap:14px}
@media(max-width:720px){.pair{grid-template-columns:1fr}}
.tag{font-size:11px;color:var(--dim);margin:0 0 4px}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px}
.lbl{color:var(--accent);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;margin-bottom:8px}
.plain{margin:0;font-size:14px} .head{margin:0 0 8px;font-size:16px;font-weight:700;line-height:1.45}
.rest{margin:0;font-size:13px;color:var(--dim)} code{background:#0f172a;padding:0 4px;border-radius:4px;font-size:12.5px}
</style></head><body><h1>Headline mock (throwaway spike)</h1><p class="sub">Same answer text both sides; only the presentation differs.</p>
${rows}</body></html>`);
console.log('mock.html written');
