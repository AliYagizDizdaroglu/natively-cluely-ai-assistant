// Per-(arm, id) record files: <root>/<arm>/<id>.a<n>.json (PREREG section 7 "Resume"). A third attempt is never made. Text lives only in these out files.
import fs from 'node:fs';
import path from 'node:path';

export const recPath = (root, arm, id, a) => path.join(root, arm, `${id}.a${a}.json`);
export function makeStore(root, arm, attempt) {
  fs.mkdirSync(path.join(root, arm), { recursive: true });
  return {
    has: (id) => fs.existsSync(recPath(root, arm, id, attempt)),
    read: (id) => JSON.parse(fs.readFileSync(recPath(root, arm, id, attempt), 'utf8')),
    write: (id, rec) => { const f = recPath(root, arm, id, attempt), tmp = `${f}.tmp`; fs.writeFileSync(tmp, JSON.stringify(rec)); fs.renameSync(tmp, f); },   // atomic: a killed run never leaves a half record that "exists"
  };
}
// every attempt number that exists for (arm, id)
export function attemptsOf(root, arm, id) {
  const d = path.join(root, arm); if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).map((f) => new RegExp(`^${id}\\.a(\\d+)\\.json$`).exec(f)).filter(Boolean).map((m) => Number(m[1])).sort((a, b) => a - b);
}
export const readRec = (root, arm, id, a) => JSON.parse(fs.readFileSync(recPath(root, arm, id, a), 'utf8'));
