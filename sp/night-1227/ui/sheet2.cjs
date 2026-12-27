const fs = require('fs'), path = require('path');
const { chromium } = require('C:/Users/sotka/natively-wt/v1-keep/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const sheet = async (out, names, cellW) => {
    const html = `<body style="margin:0;background:#f0f;display:flex;gap:6px;align-items:flex-start;font:14px sans-serif">` + names.map((n) => `<div style="background:#fff;width:${cellW}px"><div>${n}</div><img style="width:${cellW}px" src="data:image/png;base64,${fs.readFileSync(path.join(__dirname, n + '.png')).toString('base64')}"></div>`).join('') + '</body>';
    const p = await b.newPage({ viewport: { width: names.length * (cellW + 6), height: 100 } });
    await p.setContent(html, { waitUntil: 'load' }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, out), fullPage: true }); await p.close();
  };
  await sheet('sheet-timings-states.png', ['one', 'empty', 'unmeasured', 'failed'].map((s) => `timings-${s}-dark`), 420);
  await sheet('sheet-timings-light-many.png', ['timings-many-light', 'timings-many-600-dark', 'timings-failed-light', 'timings-nofile-light'], 460);
  await b.close();
})();
