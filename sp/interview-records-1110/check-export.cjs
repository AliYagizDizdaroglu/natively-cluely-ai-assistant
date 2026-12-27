// Structure-only check of an export folder (prints counts/offsets/labels, never transcript or answer text).
// usage: node check-export.cjs <export dir>
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8').split(/\r?\n/);
const j = JSON.parse(fs.readFileSync(path.join(dir, 'interview.json'), 'utf8'));
const entries = md.map((l) => /^\W*\[?(-?\d+):(\d\d)\]?\W*\s*\**(INTERVIEWER|ME|ASSISTANT|ANSWER)\b/.exec(l)).filter(Boolean);
const offs = entries.map((m) => (m[1].startsWith('-') ? -1 : 1) * (Math.abs(+m[1]) * 60 + +m[2]));
const labels = {}; for (const m of entries) labels[m[3]] = (labels[m[3]] ?? 0) + 1;
let backwards = 0; for (let i = 1; i < offs.length; i++) if (offs[i] < offs[i - 1]) backwards++;
const durS = Math.round((j.meeting.duration_ms ?? 0) / 1000);
console.log('header keys:', md.slice(0, 14).filter((l) => /^\s*[-*]?\s*\**[A-Za-z ]+\**:/.test(l)).map((l) => l.split(':')[0].replace(/[-*\s]+/g, ' ').trim()).join(' | '));
console.log('timeline entries', entries.length, 'labels', JSON.stringify(labels));
console.log('offset min', Math.min(...offs), 's  max', Math.max(...offs), 's  meeting duration', durS, 's  out-of-order', backwards, ' negative', offs.filter((o) => o < 0).length);
console.log('json: transcripts', j.transcripts.length, 'interactions', j.interactions.length, 'integrity', JSON.stringify(j.integrity));
const slice = fs.readFileSync(path.join(dir, 'logs', 'verbal-diag.meeting.log'), 'utf8').split(/\r?\n/).filter(Boolean);
const ts = slice.map((l) => /^\[(\d{4}-[^\]]+Z)\]/.exec(l)?.[1]).filter(Boolean).map(Date.parse);
const st = j.meeting.start_time;
console.log('verbal-diag slice lines', slice.length, 'first', ((Math.min(...ts) - st) / 1000).toFixed(0), 's  last', ((Math.max(...ts) - st) / 1000).toFixed(0), 's (window -60 .. duration+300)');
