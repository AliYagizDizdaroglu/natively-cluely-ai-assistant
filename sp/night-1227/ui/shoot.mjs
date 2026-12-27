import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start, WT } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(WT + '/package.json')('playwright');
const { server, cases, url } = await start();
const svc = await server.ssrLoadModule(WT + '/electron/services/callTimings.ts');

// Synthetic states, summarised by the app's own summarizeTimings.
const T0 = 1_000_000;
const row = (id, o = {}) => {
  const at = T0 + id * 20_000;
  const total = o.total ?? 1500;
  return { id, voiceStoppedAt: at, finalAt: at + 400, decidedAt: at + 900, startedAt: at + 905, queueWaitMs: 5, askedAt: at + 930,
    firstShownAt: at + total, finishedAt: at + total + 100, writer: '4 Live', backup: null, qwen: null, failed: false, ...o.patch };
};
const writers = ['4 Live', '4 Live', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'qwen-local'];
const many = Array.from({ length: 40 }, (_, i) => row(i + 1, { total: i % 3 === 0 && i < 36 ? 5200 + i * 130 : 1300 + i * 20, patch: { writer: writers[i % 5] } }));
const empty = { voiceStoppedAt: null, finalAt: null, askedAt: null, firstShownAt: null, finishedAt: null, startedAt: null, queueWaitMs: null, writer: null };
const sum = (rows) => svc.summarizeTimings(rows, T0);
cases.real = svc.readCallTimings(path.join(process.env.LOCALAPPDATA, 'natively', 'call-timings'), 'e261b894-8d42-43b3-88e9-b7c48ca0b454');
cases.nofile = null;
cases.one = sum([row(1)]);
cases.many = sum(many);
cases.empty = sum([1, 2, 3].map((i) => row(i, { patch: empty })));
cases.unmeasured = sum([row(1), row(2), row(3, { patch: { voiceStoppedAt: null } }), row(4, { patch: { voiceStoppedAt: null } }), row(5, { patch: { firstShownAt: null, finishedAt: null } })]);
cases.failed = sum([row(1), row(2, { patch: { failed: true, firstShownAt: null, writer: null } }), row(3, { patch: { failed: true, writer: null } }), row(4, { total: 9000 }), row(5, { patch: { firstShownAt: null, finishedAt: null, writer: null } })]);
cases.same = { ...sum([row(1, { total: 6000 }), row(2)]), slow: [{ atMs: 20000, totalMs: 6000, step: null, stepMs: null }, { atMs: 20000, totalMs: 6000, step: null, stepMs: null }] };

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = new Set();
const open = async (query, width, height) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.25 });
  page.on('pageerror', (e) => errors.add(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.add(m.text().slice(0, 200)); });
  await page.goto(url + '?' + query, { waitUntil: 'networkidle', timeout: 180000 });
  return page;
};
const shot = (page, name) => page.screenshot({ path: path.join(HERE, process.env.OUT || '.', name + '.png') });

// 1. Meeting details, Summary tab
const details = async (c, theme, width, name) => {
  const page = await open(`view=details&case=${c}&theme=${theme}`, width, 800);
  await page.getByText('A short sample overview.').waitFor();
  await page.waitForTimeout(600);
  const main = page.locator('main');
  const h = await main.evaluate((el) => el.scrollHeight);
  await page.setViewportSize({ width, height: Math.min(h, 2200) });
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => {
    const m = document.querySelector('main'); const s = [...document.querySelectorAll('h2')].find((e) => e.textContent === 'Answer timing')?.closest('section');
    return { hOverflow: m.scrollWidth - m.clientWidth, text: s ? s.innerText : null };
  });
  console.log(name, JSON.stringify(info));
  await shot(page, name);
  await page.close();
};
for (const theme of ['dark', 'light']) for (const c of ['real', 'nofile', 'one', 'many', 'empty', 'unmeasured', 'failed']) await details(c, theme, 1000, `timings-${c}-${theme}`);
for (const theme of ['dark', 'light']) await details('real', theme, 420, `timings-real-narrow-${theme}`);
await details('many', 'dark', 600, 'timings-many-600-dark');

if (process.env.PART === 'timings') { console.log('errors', [...errors].slice(0, 10)); await browser.close(); await server.close(); process.exit(0); }
// 2. Overlay status line
const refused = 'Deepgram refused: check key or credit. 4 Live is supplying the words';
const amber = 'Deepgram reconnecting, 4 Live is supplying the words';
const words = 'So can you walk me through how you would design a rate limiter for a public API';
const status = (o) => ({ channel: 'interviewer', provider: 'deepgram', ...o });
const overlay = async (theme, name, steps, { bg, expand } = {}) => {
  const page = await open(`view=overlay&theme=${theme}${bg ? '&bg=' + encodeURIComponent(bg) : ''}`, 840, 700);
  await page.waitForTimeout(1200);
  for (const [k, d] of steps) { await page.evaluate(([k, d]) => window.emit(k, d), [k, d]); await page.waitForTimeout(250); }
  if (expand) await page.getByLabel('Expand error details').click();
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const notes = [...document.querySelectorAll('span')].filter((e) => /Deepgram|No transcript|Mic:|Reconnecting/.test(e.textContent) && e.className.includes('truncate'));
    return notes.map((e) => { const r = e.getBoundingClientRect(); const m = e.closest('[style*="mask"]')?.getBoundingClientRect();
      return { text: e.textContent, title: e.title, clippedPx: e.scrollWidth - e.clientWidth, maskFadeFromPct: m ? [Math.round((r.top - m.top) / m.height * 100), Math.round((r.bottom - m.top) / m.height * 100)] : null }; });
  });
  console.log(name, JSON.stringify(info));
  await shot(page, name);
  await page.close();
};
const say = ['onNativeAudioTranscript', { speaker: 'interviewer', text: words, final: true }];
const st = (o) => ['onSttStatusChanged', status(o)];
const amberS = st({ state: 'reconnecting', note: amber });
const refusedS = st({ state: 'failed', note: refused, error: '401 Deepgram refused: check key or credit (Unexpected server response: 401)' });
for (const theme of ['dark', 'light']) {
  await overlay(theme, `stt-healthy-${theme}`, [say]);
  await overlay(theme, `stt-amber-${theme}`, [say, amberS]);
  await overlay(theme, `stt-amber-no-words-${theme}`, [amberS]);
  await overlay(theme, `stt-refused-4live-${theme}`, [say, refusedS]);
  await overlay(theme, `stt-no-transcript-${theme}`, [say, st({ state: 'failed', note: 'No transcript' })]);
  await overlay(theme, `stt-cleared-${theme}`, [say, amberS, st({ state: 'connected' })]);
  await overlay(theme, `stt-refused-expanded-${theme}`, [say, refusedS], { expand: true });
  await overlay(theme, `stt-amber-expanded-${theme}`, [say, amberS], { expand: true });
}
await overlay('dark', 'stt-refused-mic-failed-dark', [say, refusedS, ['onSttStatusChanged', { channel: 'user', provider: 'deepgram', state: 'failed', error: '401 Unauthorized' }]]);
await overlay('dark', 'stt-amber-over-white-dark', [say, amberS], { bg: '#ffffff' });

console.log('errors', [...errors].slice(0, 10));
await browser.close();
await server.close();
