// Contrast of the status line, read from the screenshot pixels: line background (median) against the 97th-percentile farthest pixel.
const fs = require('fs'), path = require('path');
const { chromium } = require('C:/Users/sotka/natively-wt/v1-keep/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage();
  const lines = { 'stt-amber': 175, 'stt-refused-4live': 149, 'stt-no-transcript': 149 };
  for (const t of ['dark', 'light']) for (const [n, y] of Object.entries({ ...lines, 'stt-healthy': 149 })) {
    const src = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, `${n}-${t}.png`)).toString('base64');
    const r = await p.evaluate(async ([src, y]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const k = img.width / 800;   // coordinates were read on the 800 px wide sheet cell
      const d = g.getImageData(250 * k, (y - 8) * k, 400 * k, 16 * k).data;
      const lum = []; for (let i = 0; i < d.length; i += 4) { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; lum.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2])); }
      const s = [...lum].sort((a, b) => a - b); const med = s[s.length >> 1];
      const far = lum.map((l) => (Math.max(l, med) + 0.05) / (Math.min(l, med) + 0.05)).sort((a, b) => a - b);
      return far[Math.floor(far.length * 0.97)].toFixed(2);
    }, [src, y]);
    console.log(`${n}-${t}`, r);
  }
  await b.close();
})();
