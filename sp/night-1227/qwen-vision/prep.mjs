// Render the 26 screens, apply the app's transform, calibrate the pass check (reference passes, stub fails). No model.
import fs from 'node:fs';
import path from 'node:path';
import { HERE, req, runCode } from './lib.mjs';
import { TASKS } from './tasks.mjs';
const { chromium } = req('playwright'), sharp = req('sharp');
const browser = await chromium.launch({ channel: 'chrome' });
let bytes = [];
try {
  for (const t of TASKS) {
    const page = await browser.newPage({ viewport: { width: t.w, height: t.h }, deviceScaleFactor: 1 });
    await page.setContent(t.html);
    const png = await page.screenshot(); await page.close();
    fs.writeFileSync(path.join(HERE, 'img', `${t.id}.png`), png);
    const t0 = Date.now();
    const jpg = await sharp(png).resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
    bytes.push({ ms: Date.now() - t0, kb: Math.round(jpg.length / 1024) });
    fs.writeFileSync(path.join(HERE, 'img', `${t.id}.jpg`), jpg);
  }
} finally { await browser.close(); }
console.log('rendered', TASKS.length, 'sharp ms max', Math.max(...bytes.map((b) => b.ms)), 'jpg kB max', Math.max(...bytes.map((b) => b.kb)));
let ok = 0, n = 0; const bad = [];
for (const t of TASKS.filter((x) => x.judge === 'code')) {
  n++;
  const ref = runCode(t, '```python\n' + t.ref + '\n```'), stub = runCode(t, '```python\n' + t.stub + '\n```');
  if (ref.pass && !stub.pass) ok++; else bad.push(`${t.id}:ref=${ref.why},stub=${stub.why}`);
}
console.log('pass check calibration', ok, '/', n, bad.join(' '));
