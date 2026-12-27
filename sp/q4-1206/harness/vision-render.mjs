// bq-1204 AMENDMENT-vision: render the 10 coding problems to PNG "shared editor" screenshots (Playwright chromium, channel chrome).
// Playwright comes from MAIN's node_modules (read-only; nothing installed). usage: node vision-render.mjs   -> vision/img/<id>.png
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildHtml, IMAGE_SIZES } from './lib/vision-core.mjs';
import { MAIN } from './lib/app-chain.mjs';
import { loadSharp, convertAll } from './lib/vision-image.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(`${MAIN}/package.json`)('playwright');
const problems = JSON.parse(fs.readFileSync(path.join(HERE, 'coding', 'problems.json'), 'utf8')).problems;
const out = path.join(HERE, 'vision', 'img'); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const p of problems) {
    const { w, h } = IMAGE_SIZES[p.id];
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(buildHtml(p)); await page.screenshot({ path: path.join(out, `${p.id}.png`), clip: { x: 0, y: 0, width: w, height: h } }); await page.close();
    console.log(`rendered ${p.id} ${w}x${h} ${fs.statSync(path.join(out, `${p.id}.png`)).size} bytes`);
  }
} finally { await browser.close(); }

// the app's transform (LLMHelper.ts:958-965): fit inside 1280x1280, JPEG q80 -> vision/img-app/<id>.jpg + sizes.json (what the model is shown)
const rows = await convertAll({ imgDir: out, outDir: path.join(HERE, 'vision', 'img-app'), sharp: loadSharp(MAIN), ids: problems.map((p) => p.id) });
for (const r of rows) console.log(`converted ${r.id} ${r.width}x${r.height} ${r.bytes} bytes (png ${r.srcBytes})`);
