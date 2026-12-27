// Same pixel method before and after: the status line's own box, median pixel = backing, 97th-percentile farthest = ink.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { start, WT } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, process.env.OUT);
fs.mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(WT + '/package.json')('playwright');
const { server, url } = await start();
const browser = await chromium.launch({ channel: 'msedge' });
const reader = await browser.newPage();
const ratio = (buf) => reader.evaluate(async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const lum = []; for (let i = 0; i < d.length; i += 4) lum.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]));
  const med = [...lum].sort((a, b) => a - b)[lum.length >> 1];
  const far = lum.map((l) => (Math.max(l, med) + 0.05) / (Math.min(l, med) + 0.05)).sort((a, b) => a - b);
  return +far[Math.floor(far.length * 0.97)].toFixed(2);
}, 'data:image/png;base64,' + buf.toString('base64'));

const amber = 'Deepgram reconnecting, 4 Live is supplying the words';
const refused = 'Deepgram refused: check key or credit. 4 Live is supplying the words';
const states = {
  amber: { state: 'reconnecting', note: amber },
  refused: { state: 'failed', note: refused, standIn: true, error: '401 Deepgram refused: check key or credit (Unexpected server response: 401)' },
  'no-transcript': { state: 'failed', note: 'No transcript' },
};
const words = 'So can you walk me through how you would design a rate limiter for a public API';
const table = {};
const run = async (name, theme, desk, { mic, expand } = {}) => {
  const page = await browser.newPage({ viewport: { width: 840, height: 700 }, deviceScaleFactor: 1.25 });
  await page.goto(`${url}?view=overlay&theme=${theme}${desk ? '&bg=' + encodeURIComponent(desk) : ''}`, { waitUntil: 'networkidle', timeout: 180000 });
  await page.waitForTimeout(1200);
  const s = states[name];
  await page.evaluate(([w]) => window.emit('onNativeAudioTranscript', { speaker: 'interviewer', text: w, final: true }), [words]);
  await page.evaluate(([s]) => window.emit('onSttStatusChanged', { channel: 'interviewer', provider: 'deepgram', ...s }), [s]);
  if (mic) await page.evaluate(() => window.emit('onSttStatusChanged', { channel: 'user', provider: 'deepgram', state: 'failed', error: '401 Unauthorized' }));
  await page.waitForTimeout(500);
  if (expand) await page.getByLabel('Expand error details').click();
  await page.waitForTimeout(900);
  const line = page.getByTitle(s.note, { exact: true });
  const key = `${name}${mic ? '+mic' : ''}${expand ? '+open' : ''} ${theme} on ${desk || 'default'}`;
  const clipped = await line.evaluate((e) => e.scrollWidth - e.clientWidth);
  if (!expand) table[key] = { ratio: await ratio(await line.screenshot({ animations: 'disabled' })), clippedPx: clipped, wordsShown: await page.getByText(words).count() };
  const top = await line.boundingBox();
  await page.screenshot({ path: path.join(OUT, key.replace(/ on /, '-').replace(/[ #+]/g, '-') + '.png'), clip: { x: 90, y: Math.max(0, top.y - 70), width: 660, height: expand ? 420 : 200 } });
  await page.close();
};
for (const theme of ['dark', 'light']) {
  for (const name of Object.keys(states)) for (const desk of ['', '#000000', '#ffffff']) await run(name, theme, desk);
  await run('refused', theme, '', { mic: true });
  await run('refused', theme, '', { expand: true });
}
console.log(Object.entries(table).map(([k, v]) => `${k}: ${v.ratio}:1 clipped=${v.clippedPx} words=${v.wordsShown}`).join('\n'));
fs.writeFileSync(path.join(OUT, 'contrast.json'), JSON.stringify(table, null, 1));
await browser.close();
await server.close();
