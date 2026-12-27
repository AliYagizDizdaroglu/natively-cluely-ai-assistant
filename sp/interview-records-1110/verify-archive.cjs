// V-checks of one archive folder (brief section 7). Prints numbers only, never transcript/answer/prompt text.
// usage: node verify-archive.cjs <archive dir> <run folder> <db copy> <MAIN dir>
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { execFileSync } = require('child_process');
const [dir, run, dbCopy, MAIN] = process.argv.slice(2);
const out = (k, v) => console.log(`${k.padEnd(5)} ${v}`);
const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.relative(dir, path.join(d, e.name)).replace(/\\/g, '/')); })(dir);
out('V3', `files: ${files.sort().join(', ')}  tmp=${files.filter(f => /\.tmp$/.test(f)).length} rawPrompts=${files.includes('prompts.jsonl')}`);
const start = man.startTimeMs ?? man.meeting?.startTimeMs;
const wav = {};
for (const t of ['interviewer', 'me']) {
    const b = fs.readFileSync(path.join(dir, 'audio', `${t}.wav`));
    const h = { riff: b.toString('ascii', 0, 4), riffSize: b.readUInt32LE(4), fmt: b.readUInt16LE(20), ch: b.readUInt16LE(22), rate: b.readUInt32LE(24), bps: b.readUInt32LE(28), align: b.readUInt16LE(32), bits: b.readUInt16LE(34), data: b.readUInt32LE(40) };
    const sec = h.data / 32000;
    wav[t] = { b, sec };
    out('V4', `${t}: RIFF ${h.riff} size ok=${h.riffSize === b.length - 8} data ok=${h.data === b.length - 44} pcm=${h.fmt === 1} ch=${h.ch} rate=${h.rate} bps=${h.bps} align=${h.align} bits=${h.bits}`);
    out('V8', `${t}: bytes=${b.length} == 32000*sec+44: ${b.length === h.data + 44 && h.data % 2 === 0}  MB/h=${(b.length / 1e6 / (sec / 3600)).toFixed(1)} (<=115.2)`);
}
const dur = man.durationMs, dbDur = man.dbDurationMs;
const wi = wav.interviewer.sec, wm = wav.me.sec;
out('V5', `wavSec interviewer=${wi.toFixed(2)} me=${wm.toFixed(2)} |diff|=${Math.abs(wi - wm).toFixed(2)} (<=1); manifest durationMs=${dur} -> ${(dur / 1000 - 1).toFixed(1)}..${(dur / 1000 + 62).toFixed(1)}: ${wi >= dur / 1000 - 1 && wi <= dur / 1000 + 62}; dbDurationMs=${dbDur} -> ${wi >= dbDur / 1000 && wi <= dbDur / 1000 + 62}`);
const launcher = fs.readFileSync(path.join(MAIN, 'electron/test/golden/interview60.runs/b1-smoke.launcher.log'), 'utf8');
const stops = [...launcher.matchAll(/APP STOP\s+taskkill tree pid=\d+/g)];
out('V5', `meeting start ${new Date(start).toISOString()}  (kill time: compare with the run's done.json below)`);
try { const d = JSON.parse(fs.readFileSync(path.join(run, 'interview60.flight.done.json'), 'utf8')); out('V5', `done.json keys: ${Object.keys(d).join(',')}`); } catch { }
// V6 alignment: RMS before 5 interviewer lines vs quietest 1 s
const md = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8').split(/\r?\n/);
const iv = md.map(l => /\[(\d+):(\d\d)\]\s*\**INTERVIEWER/.exec(l)).filter(Boolean).map(m => +m[1] * 60 + +m[2]);
const s16 = wav.interviewer.b.subarray(44);
const rms = (a, z) => { a = Math.max(0, Math.floor(a * 16000)); z = Math.min(s16.length / 2, Math.floor(z * 16000)); let s = 0; for (let i = a; i < z; i++) { const v = s16.readInt16LE(i * 2); s += v * v; } return z > a ? Math.sqrt(s / (z - a)) : 0; };
let q = Infinity; for (let t = 0; t + 1 <= wi; t += 1) q = Math.min(q, rms(t, t + 1));
const pick = [0, 0.25, 0.5, 0.75, 1].map(f => iv[Math.min(iv.length - 1, Math.floor(f * (iv.length - 1)))]);
out('V6', `quietest 1 s RMS=${q.toFixed(1)}; RMS over [off-8,off] for 5 INTERVIEWER lines: ${pick.map(o => `${o}s:${(rms(o - 8, o) / Math.max(q, 1)).toFixed(0)}x`).join(' ')} (>=10x)`);
const sm = wav.me.b.subarray(44); let nz = 0, pk = 0; for (let t = 0; t < wm; t++) { let s = 0, n = 0; for (let i = t * 16000; i < Math.min((t + 1) * 16000, sm.length / 2); i++) { const v = sm.readInt16LE(i * 2); s += v * v; n++; } const r = Math.sqrt(s / Math.max(n, 1)); if (r > 0) nz++; pk = Math.max(pk, r); }
out('V6', `me.wav non-zero seconds=${nz} peak RMS=${pk.toFixed(0)} (not gated)`);
out('V7', `realSec interviewer=${man.tracks?.interviewer?.realSec} me=${man.tracks?.me?.realSec} statsAsOf=${man.statsAsOf}`);
// V9 counts vs DB copy via export --list
const list = execFileSync(process.execPath, [path.join(MAIN, 'scripts/export-interview.mjs'), '--list', '--db', dbCopy], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[1];
const mh = md.slice(0, 20).join('\n');
out('V9', `md header lines=${/Transcript lines\**:?\**\s*(\d+)/.exec(mh)?.[1]} answers=${/Answers\**:?\**\s*(\d+)/.exec(mh)?.[1]}  manifest counts=${JSON.stringify(man.counts)}  --list row0: ${list?.replace(/\s+/g, ' ').slice(0, 60)}`);
// V10 one format
const tmp = path.join(path.dirname(dbCopy), 'v10-export'); fs.rmSync(tmp, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(MAIN, 'scripts/export-interview.mjs'), '--id', man.meetingId, '--db', dbCopy, '--out', tmp, '--logs', MAIN], { stdio: 'ignore' });
const tl = (t) => t.slice(t.indexOf('## Timeline'));
const a = fs.readFileSync(path.join(dir, 'interview.md'), 'utf8'), e = fs.readFileSync(path.join(tmp, 'interview.md'), 'utf8');
const ja = JSON.parse(fs.readFileSync(path.join(dir, 'interview.json'), 'utf8')), je = JSON.parse(fs.readFileSync(path.join(tmp, 'interview.json'), 'utf8'));
out('V10', `timeline identical=${tl(a) === tl(e)}  transcripts deepEqual=${JSON.stringify(ja.transcripts) === JSON.stringify(je.transcripts)} interactions deepEqual=${JSON.stringify(ja.interactions) === JSON.stringify(je.interactions)}`);
// V11 prompts
let pz = []; try { pz = zlib.gunzipSync(fs.readFileSync(path.join(dir, 'prompts.jsonl.gz'))).toString('utf8').split('\n').filter(Boolean); } catch (x) { out('V11', `gz read failed ${x.message}`); }
const legacy = fs.readFileSync(path.join(run, fs.readdirSync(run).find(f => /verbal-prompts/.test(f)) ?? 'verbal-prompts.log'), 'utf8').split('\n').filter(Boolean);
const atOf = (l) => { try { return Date.parse(JSON.parse(l).at); } catch { return NaN; } };
const kill = Date.parse(man.statsAsOf) + 60000;
const win = legacy.filter(l => { const t = atOf(l); return t >= start && t <= kill; });
const setA = new Set(pz); const missing = win.filter(l => !setA.has(l)).length;
out('V11', `gz lines=${pz.length} legacy lines in [start, statsAsOf+60s]=${win.length} legacy lines missing from gz=${missing}  gz KB=${(fs.statSync(path.join(dir, 'prompts.jsonl.gz')).size / 1024).toFixed(0)}`);
// V12 diag slice
const ds = fs.readFileSync(path.join(dir, 'logs/verbal-diag.meeting.log'), 'utf8').split(/\r?\n/).map(l => /^\[(\d{4}-[^\]]+Z)\]/.exec(l)?.[1]).filter(Boolean).map(Date.parse);
out('V12', `slice first=${((Math.min(...ds) - start) / 1000).toFixed(1)} s last=${((Math.max(...ds) - start) / 1000).toFixed(1)} s (>= -1, <= ${(dur / 1000 + 300).toFixed(0)})`);
const dl = fs.readFileSync(path.join(dir, 'logs/natively_debug.log'), 'utf8');
out('V3', `debug log first line == manifest sessionHeader: ${dl.split(/\r?\n/)[0] === man.sessionHeader}  KB=${(dl.length / 1024).toFixed(0)}`);
out('V13', `failures=${JSON.stringify(man.failures)} appCommit=${man.appCommit} modeReason=${man.modeReason} archivedBy=${man.archivedBy} headerRepaired=${JSON.stringify(Object.fromEntries(Object.entries(man.tracks ?? {}).map(([k, v]) => [k, v.headerRepaired])))}`);
for (const f of ['interview.md', 'interview.json', 'logs/verbal-diag.meeting.log', 'logs/natively_debug.log']) out('V8', `${f} KB=${(fs.statSync(path.join(dir, f)).size / 1024).toFixed(0)} per h=${(fs.statSync(path.join(dir, f)).size / 1024 / (wi / 3600)).toFixed(0)}`);
