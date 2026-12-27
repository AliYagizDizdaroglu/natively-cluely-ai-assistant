const fs = require('fs'), path = require('path');
const { chromium } = require('C:/Users/sotka/natively-wt/v1-keep/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const sheet = async (out, names, cols, cellW) => {
    const html = `<body style="margin:0;background:#f0f;display:grid;grid-template-columns:repeat(${cols},${cellW}px);gap:6px;align-items:start;font:14px sans-serif">` + names.map((n) => `<div style="background:#fff"><div>${n}</div><img style="width:${cellW}px;display:block" src="data:image/png;base64,${fs.readFileSync(path.join(__dirname, n + '.png')).toString('base64')}"></div>`).join('') + '</body>';
    const p = await b.newPage({ viewport: { width: cols * cellW + (cols - 1) * 6, height: 100 } });
    await p.setContent(html, { waitUntil: 'load' }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, out), fullPage: true }); await p.close();
  };
  const names = [];
  for (const s of ['amber', 'refused', 'no-transcript']) for (const t of ['dark', 'light']) names.push(`${s}-${t}-default`);
  const extra = ['refused-mic-dark-default', 'refused-mic-light-default', 'refused-open-dark-default', 'refused-open-light-default', 'amber-light--000000', 'refused-dark--ffffff'];
  for (const d of ['before', 'after']) { await sheet(`sheet-${d}-stt.png`, names.map((n) => `${d}/${n}`), 2, 700); await sheet(`sheet-${d}-stt-extra.png`, extra.map((n) => `${d}/${n}`), 2, 700); }
  await sheet('sheet-after-timings.png', ['real', 'failed', 'many', 'empty'].map((c) => `after/timings-${c}-${c === 'many' ? 'light' : 'dark'}`), 4, 460);
  await b.close();
})();
