// smalltalk25 step 1b: renders every clip of items.json with Windows SAPI exactly like live40/make-clips.mjs and MAIN's
// interview60.build-audio-local.mjs (voice 'Microsoft David Desktop', rate 0, 24 kHz mono 16-bit) into SP\smalltalk\clips ONLY.
// No Gemini TTS, no key, no network. Writes clips/manifest.json (voice, rate, per-clip seconds, sha12 of the whole file). Prints ids, seconds and counts only.
//   node make-clips.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), DIR = path.join(HERE, 'clips');
fs.mkdirSync(DIR, { recursive: true });
const SR = 24000, VOICE = 'Microsoft David Desktop', RATE = 0;
const { items } = JSON.parse(fs.readFileSync(path.join(HERE, 'items.json'), 'utf8'));
const sha12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
function wavInfo(b) {
    if (b.toString('ascii', 0, 4) !== 'RIFF') throw new Error('not a RIFF wav');
    let off = 12, rate = 0, ch = 0, bits = 0;
    while (off < b.length - 8) {
        const idc = b.toString('ascii', off, off + 4), len = b.readUInt32LE(off + 4);
        if (idc === 'fmt ') { ch = b.readUInt16LE(off + 10); rate = b.readUInt32LE(off + 12); bits = b.readUInt16LE(off + 22); }
        if (idc === 'data') return { rate, ch, bits, seconds: Math.min(len, b.length - off - 8) / (rate * ch * (bits / 8)) };
        off += 8 + len;
    }
    throw new Error('no data chunk');
}
function render(q, out) {
    const ps = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
try { $s.SelectVoice(${JSON.stringify(VOICE)}) } catch { }
$s.Rate = ${RATE}
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${SR}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile(${JSON.stringify(out)}, $fmt)
$s.Speak(${JSON.stringify(q)})
$s.SetOutputToNull()
$s.Dispose()
`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'pipe' });
}
const manifest = {}, suspect = []; let total = 0;
for (const it of items) {
    const out = path.join(DIR, `${it.id}.wav`), stamp = path.join(DIR, `${it.id}.txt`);
    const cachedOk = fs.existsSync(out) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === it.text;
    if (!cachedOk) { render(it.text, out); fs.writeFileSync(stamp, it.text); }
    const b = fs.readFileSync(out), info = wavInfo(b);
    if (info.bits !== 16 || info.ch !== 1 || info.rate !== SR) throw new Error(`${it.id}: ${info.rate} Hz ${info.ch} ch ${info.bits}-bit`);
    if (info.seconds < 0.3) throw new Error(`${it.id}: clip under 0.3 s`);
    const wps = it.text.trim().split(/\s+/).length / info.seconds;
    if (wps < 1.6 || wps > 5.0) suspect.push(`${it.id} ${wps.toFixed(2)} w/s`);
    total += info.seconds;
    manifest[it.id] = { seconds: +info.seconds.toFixed(2), sampleRate: info.rate, sha12: sha12(b), textSha12: sha12(Buffer.from(it.text)) };
    console.log(`${it.id.padEnd(5)} ${info.seconds.toFixed(1).padStart(5)}s ${wps.toFixed(2)} w/s ${cachedOk ? 'cached' : 'rendered'}`);
}
fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify({ voice: VOICE, rate: RATE, sampleRate: SR, suspectRate: suspect, clips: manifest }, null, 1));
console.log(`${items.length} clips, ${total.toFixed(1)} s of speech, suspect rate ${suspect.length ? suspect.join(', ') : 'none'}`);
