// For one roster id in a smoke run: its play window (timeline), the drill windows, and the debug-log line NAMES (no text) around it.
// node lost-q.cjs <run-dir> <id>
const fs = require('fs'), path = require('path');
const [dir, id] = process.argv.slice(2);
const t = JSON.parse(fs.readFileSync(path.join(dir, 'interview60.timeline.json'), 'utf8'));
const items = t.items ?? t.timeline ?? t;
const i = items.findIndex((x) => x.id === id);
const pick = (x) => x && { id: x.id, kind: x.kind, level: x.level, keys: Object.keys(x).join(',') };
console.log('timeline keys', Object.keys(t).join(','), 'startedMs', t.startedMs ?? t.startedAt);
console.log('prev', JSON.stringify(pick(items[i - 1])), '\nitem', JSON.stringify(items[i]?.id), JSON.stringify(Object.fromEntries(Object.entries(items[i] ?? {}).filter(([k]) => !/text|q$|question|answer/i.test(k)))));
console.log('next', JSON.stringify(Object.fromEntries(Object.entries(items[i + 1] ?? {}).filter(([k]) => !/text|q$|question|answer/i.test(k)))));
const counts = (f, re) => (fs.readFileSync(f, 'utf8').match(re) || []).length;
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
console.log('haiku jsonl lines', fs.existsSync(path.join(dir, 'b1-smoke.haiku-shadow.jsonl')) ? fs.readFileSync(path.join(dir, 'b1-smoke.haiku-shadow.jsonl'), 'utf8').trim().split('\n').length : 'absent in run dir',
    '| debug no-key', counts(`${H}/natively_debug.log`, /haiku shadow: no key/g), '| debug ttft', counts(`${H}/natively_debug.log`, /haiku shadow: ttft/g));
