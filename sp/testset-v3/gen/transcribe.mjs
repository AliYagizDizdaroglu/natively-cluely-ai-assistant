// Share of the script's words Deepgram (nova-3, pre-recorded) finds in a clip, in order. Prints ids and shares only, never text.
//   node ../../live4-router/launch/run-with-main-env.mjs transcribe.mjs <clips dir> <id>...   (the expected text is <id>.txt beside each clip)
import fs from 'node:fs';
import path from 'node:path';
const key = process.env.DEEPGRAM_API_KEY?.trim().replace(/^["']|["']$/g, '');
if (!key) throw new Error('no DEEPGRAM_API_KEY in env');
const NUM = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const words = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => NUM[w] ?? w);
/** Longest common word sequence. */
const lcs = (a, b) => { let prev = new Array(b.length + 1).fill(0); for (const x of a) { const cur = [0]; b.forEach((y, j) => cur.push(x === y ? prev[j] + 1 : Math.max(prev[j + 1], cur[j]))); prev = cur; } return prev[b.length]; };
const [dir, ...ids] = process.argv.slice(2);
for (const id of ids) {
    const want = words(fs.readFileSync(path.join(dir, `${id}.txt`), 'utf8'));
    const r = await fetch('https://api.deepgram.com/v1/listen?model=nova-3&language=en&smart_format=false', { method: 'POST', headers: { authorization: `Token ${key}`, 'content-type': 'audio/wav' }, body: fs.readFileSync(path.join(dir, `${id}.wav`)), signal: AbortSignal.timeout(60000) });
    if (!r.ok) { console.log(id, 'HTTP', r.status); process.exitCode = 1; continue; }
    const got = words((await r.json()).results.channels[0].alternatives[0].transcript);
    const m = lcs(want, got);
    console.log(id, `words ${m}/${want.length} matched (${Math.round(100 * m / want.length)}%), heard ${got.length}`);
}
