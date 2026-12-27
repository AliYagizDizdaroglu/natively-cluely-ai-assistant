// q4-1210 night: the video-call stand-in's own localhost server (PREREG 1.1). The CONTROLLER starts it (`node camserver.mjs`) and opens http://127.0.0.1:8765/
// in the Claude built-in browser; the harness never starts it, it only reads out/cam-heartbeat.jsonl. Bound to 127.0.0.1 only. The request logic is a pure
// function (handle) so it is tested without a socket.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { CAM } from './config.mjs';

const PAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'page');

// -> { status, type?, body?, append? }   append = the line to add to the heartbeat file
export function handle({ method, url, body, now = Date.now(), read = (f) => fs.readFileSync(path.join(PAGE, f), 'utf8') }) {
  if (method === 'GET' && (url === '/' || url === '/cam.html')) return { status: 200, type: 'text/html; charset=utf-8', body: read('cam.html') };
  if (method === 'GET' && url === '/cam-worker.js') return { status: 200, type: 'text/javascript; charset=utf-8', body: read('cam-worker.js') };
  if (method === 'POST' && url === '/hb') {
    let j; try { j = JSON.parse(body); } catch { return { status: 400 }; }
    if (!Number.isFinite(j?.frames) || j.frames < 0 || !Number.isFinite(j?.t)) return { status: 400 };
    return { status: 204, append: JSON.stringify({ frames: j.frames, t: j.t, rx: now, label: String(j.label ?? '').slice(0, 100) }) + '\n' };
  }
  return { status: 404 };
}

export function startCamServer({ port = CAM.port, file = CAM.file } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const srv = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { if (body.length < 4096) body += d; });
    req.on('end', () => {
      const r = handle({ method: req.method, url: req.url, body });
      if (r.append) fs.appendFileSync(file, r.append);
      res.writeHead(r.status, r.type ? { 'content-type': r.type, 'cache-control': 'no-store' } : {}); res.end(r.body ?? '');
    });
  });
  srv.listen(port, '127.0.0.1');
  return srv;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { startCamServer(); console.log(`camera stand-in server on http://127.0.0.1:${CAM.port}/ -> ${CAM.file}`); }
