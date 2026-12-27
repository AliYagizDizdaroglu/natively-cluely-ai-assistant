// The camera-page heartbeat FILE check (PREREG 1.1): newest < 90 s old at every 60-s check AND >= 20 fps averaged over the unit; plus the page server's request logic.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHeartbeats, checkAt, fpsOver, loadLive } from '../heartbeat.mjs';
import { handle } from '../camserver.mjs';

const NIGHT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// beats every 5 s at `fps`, starting at rx = t0, frames counted from f0
const beats = (t0, n, fps, f0 = 0) => Array.from({ length: n }, (_, i) => ({ frames: f0 + Math.round(fps * 5 * i), t: 1e12 + i * 5000, rx: t0 + i * 5000 }));

test('heartbeat: parse skips garbage lines, sorts by receive time, keeps only numeric frames/t/rx', () => {
  const text = ['{"frames":10,"t":1000,"rx":2000}', 'garbage', '', '{"frames":"x","t":1,"rx":1}', '{"frames":5,"t":500,"rx":1000}'].join('\n');
  assert.deepEqual(parseHeartbeats(text).map((b) => b.rx), [1000, 2000]); assert.deepEqual(parseHeartbeats(''), []); assert.deepEqual(parseHeartbeats(undefined), []);
});
test('heartbeat: a 60-s check is fresh iff the newest heartbeat is < 90 s old (89.9 s fresh, 90 s stale, none stale, future-dated stale)', () => {
  const b = [{ frames: 1, t: 1, rx: 1000 }];
  assert.equal(checkAt(b, 1000 + 89900).fresh, true); assert.equal(checkAt(b, 1000 + 90000).fresh, false); assert.equal(checkAt([], 5).fresh, false); assert.equal(checkAt([], 5).ageMs, null); assert.equal(checkAt(b, 500).fresh, false);
});
test('heartbeat: fps = frames gained / page seconds; 30 fps -> 30, a reload (counter drops) is skipped, one beat -> null', () => {
  assert.equal(fpsOver(beats(0, 20, 30), 0, 1e9), 30);
  const b = [...beats(0, 10, 30), ...beats(50000, 10, 30)]; b[10].t = b[9].t + 5000;   // a reload: frames restart at 0, never a negative delta
  assert.equal(fpsOver(b, 0, 1e9), 30); assert.equal(fpsOver(beats(0, 1, 30), 0, 1e9), null);
});
test('heartbeat: fps only counts beats inside the unit window', () => {
  const b = [...beats(0, 10, 5), ...beats(100000, 10, 30, 1000)]; assert.equal(fpsOver(b, 100000, 1e9), 30); assert.equal(fpsOver(b, 0, 50000), 5);
});
test('heartbeat: live iff every check fresh AND fps >= 20 (19.9 is not live, 20 is); each failure names its reason', () => {
  const fresh = [{ fresh: true }, { fresh: true }];
  assert.equal(loadLive({ beats: beats(0, 20, 20), checks: fresh, from: 0, to: 1e9 }).live, true);
  const low = loadLive({ beats: beats(0, 20, 19.9), checks: fresh, from: 0, to: 1e9 }); assert.equal(low.live, false); assert.match(low.reasons.join(), /fps/);
  const stale = loadLive({ beats: beats(0, 20, 30), checks: [{ fresh: true }, { fresh: false }], from: 0, to: 1e9 }); assert.equal(stale.live, false); assert.match(stale.reasons.join(), /1 of 2/);
  const none = loadLive({ beats: [], checks: [], from: 0, to: 1 }); assert.equal(none.live, false); assert.equal(none.reasons.length, 3 - 1);
  assert.equal(loadLive({ beats: beats(0, 20, 30), checks: [], from: 0, to: 1e9 }).live, false);
});
test('camserver: GET / serves the page, GET /cam-worker.js the worker, unknown paths 404', () => {
  const read = (f) => `<${f}>`; assert.equal(handle({ method: 'GET', url: '/', read }).body, '<cam.html>'); assert.equal(handle({ method: 'GET', url: '/cam-worker.js', read }).body, '<cam-worker.js>'); assert.equal(handle({ method: 'GET', url: '/x', read }).status, 404);
});
test('camserver: POST /hb appends {frames, t, rx, label}; bad JSON / non-numeric / negative frames = 400 and nothing appended', () => {
  const ok = handle({ method: 'POST', url: '/hb', body: JSON.stringify({ frames: 12, t: 99, label: 'Camera (NVIDIA Broadcast)' }), now: 555 });
  assert.equal(ok.status, 204); assert.deepEqual(JSON.parse(ok.append), { frames: 12, t: 99, rx: 555, label: 'Camera (NVIDIA Broadcast)' });
  for (const body of ['nope', '{"frames":"a","t":1}', '{"frames":-1,"t":1}', '{"frames":1}']) { const r = handle({ method: 'POST', url: '/hb', body }); assert.equal(r.status, 400); assert.equal(r.append, undefined); }
  assert.deepEqual(parseHeartbeats(ok.append).map((b) => b.rx), [555]);   // what the server writes is what the harness reads
});
test('page files: the page counts frames in a Worker with MediaStreamTrackProcessor, asks for "Camera (NVIDIA Broadcast)" and POSTs to /hb every 5 s', () => {
  const html = fs.readFileSync(path.join(NIGHT, 'page', 'cam.html'), 'utf8'), w = fs.readFileSync(path.join(NIGHT, 'page', 'cam-worker.js'), 'utf8');
  assert.ok(/MediaStreamTrackProcessor/.test(html) && /Camera \(NVIDIA Broadcast\)/.test(html) && /new Worker\('\/cam-worker\.js'\)/.test(html));
  assert.ok(/'\/hb'/.test(w) && /setInterval\(post, 5000\)/.test(w) && /frames\+\+/.test(w) && /value\.close\(\)/.test(w));
});
