const fs = require('fs'), path = require('path');
const { chromium } = require('C:/Users/sotka/natively-wt/v1-keep/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const sheet = async (out, names, cols, cellW, cellH) => {
    const html = `<body style="margin:0;background:#f0f;display:grid;grid-auto-rows:max-content;align-content:start;grid-template-columns:repeat(${cols},${cellW}px);gap:6px;font:14px sans-serif">` + names.map((n) => `<div style="background:#fff;overflow:hidden"><div>${n}</div><div style="height:${cellH}px;overflow:hidden"><img style="width:${cellW}px" src="data:image/png;base64,${fs.readFileSync(path.join(__dirname, n + '.png')).toString('base64')}"></div></div>`).join('') + '</body>';
    const p = await b.newPage({ viewport: { width: cols * cellW + (cols - 1) * 6, height: 100 } });
    await p.setContent(html, { waitUntil: 'load' }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, out), fullPage: true }); await p.close();
  };
  for (const t of ['dark', 'light']) await sheet(`sheet-stt-${t}.png`, ['healthy', 'amber', 'amber-no-words', 'refused-4live', 'no-transcript', 'cleared'].map((s) => `stt-${s}-${t}`), 2, 800, 260);
  await sheet('sheet-stt-expanded.png', ['stt-refused-expanded-dark', 'stt-refused-expanded-light', 'stt-amber-expanded-dark', 'stt-amber-expanded-light', 'stt-refused-mic-failed-dark', 'stt-amber-over-white-dark'], 2, 800, 440);
  await b.close();
})();
