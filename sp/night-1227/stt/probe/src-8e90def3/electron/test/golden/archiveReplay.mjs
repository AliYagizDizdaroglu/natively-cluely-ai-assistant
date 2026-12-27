/**
 * Turns an archived interview folder into harness input:
 *
 *   node electron/test/golden/archiveReplay.mjs <archive folder> --out <dir> [--force]
 *
 *   <dir>/replay.wav                     the interviewer track, to play as ONE file
 *   <dir>/interview60.timeline.json      items with the interview60 timeline's per-item fields
 *   <dir>/replay.questions.draft.mjs     the same items as a question bank
 *
 * Both are DRAFTS: the texts are the transcriber's final lines and need a hand check before anything is graded.
 * Nothing plays them yet: no "play this WAV" mode exists, so the timeline has no startedMs, playedAt or log offsets and
 * the interview60 readers cannot score it as it is.
 * The output holds interview text, so it may not be written inside a git repository or a OneDrive folder, and an existing
 * output file is never overwritten (the draft may hold hand corrections). Prints counts only.
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const HEADER_BYTES = 44;
const BYTES_PER_SEC = 32_000;   // 16 kHz mono 16-bit
const FRAME = 320;              // 20 ms
const VOICE_RMS = 30;           // the interviewer capture's own gate: below it the track holds zeros
const JOIN_SEC = 1.2;           // the app's turn VAD: a shorter pause stays inside one item
const STALE_SEC = 10;           // a final line this long after the last sound has no audio of its own
const SHORT_SEC = 2;            // the wav may end this much before the manifest's duration

const refuse = (why) => { throw new Error(why); };
const OUTPUTS = ['replay.wav', 'interview60.timeline.json', 'replay.questions.draft.mjs'];
const readJson = (file) => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return refuse(`${path.basename(file)} cannot be read: ${e.code ?? e.message}`); }
};
const round = (x) => Math.round(x * 100) / 100;

/** [start, end] seconds of every stretch with sound. */
function soundRegions(data) {
    const out = [];
    for (let off = 0; off + 2 * FRAME <= data.length; off += 2 * FRAME) {
        let sum = 0;
        for (let i = 0; i < FRAME; i++) sum += data.readInt16LE(off + 2 * i) ** 2;
        if (Math.sqrt(sum / FRAME) <= VOICE_RMS) continue;
        const start = off / BYTES_PER_SEC, end = (off + 2 * FRAME) / BYTES_PER_SEC;
        const last = out[out.length - 1];
        if (last && start - last[1] < JOIN_SEC) last[1] = end;
        else out.push([start, end]);
    }
    return out;
}

function insideGitRepo(dir) {
    for (let d = path.resolve(dir); ; d = path.dirname(d)) {
        if (fs.existsSync(path.join(d, '.git'))) return true;
        if (path.dirname(d) === d) return false;
    }
}

export function buildReplay(folder, outDir, { force = false } = {}) {
    if (insideGitRepo(outDir)) refuse(`--out ${outDir} is inside a git repository: the output holds interview text`);
    if (path.resolve(outDir).split(path.sep).some((part) => /^onedrive($| )/i.test(part))) {
        refuse(`--out ${outDir} is inside OneDrive, which would upload the interview text`);
    }
    for (const name of OUTPUTS) if (fs.existsSync(path.join(outDir, name))) refuse(`${path.join(outDir, name)} already exists; use an empty --out folder`);
    const manifest = readJson(path.join(folder, 'manifest.json'));
    if (manifest.schema !== 1 || !Number.isFinite(manifest.startTimeMs)) refuse('manifest.json is not an interview archive manifest (schema 1 with startTimeMs)');
    if (manifest.recordingClosed !== true && !force) refuse('the manifest says the recording was not closed cleanly (crash, kill or quit); --force to continue');

    const wavFile = path.join(folder, 'audio', 'interviewer.wav');
    if (!fs.existsSync(wavFile)) refuse('audio/interviewer.wav is missing');
    const wav = fs.readFileSync(wavFile);
    if (wav.length <= HEADER_BYTES || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.readUInt32LE(24) !== 16000) refuse('audio/interviewer.wav is not a 16 kHz WAV with audio in it');
    const wavSec = (wav.length - HEADER_BYTES) / BYTES_PER_SEC;
    const wantSec = (manifest.durationMs ?? 0) / 1000;
    if (!force && (wav.readUInt32LE(40) !== wav.length - HEADER_BYTES || wavSec < wantSec - SHORT_SEC)) {
        refuse(`audio/interviewer.wav is short or cut: ${wavSec.toFixed(1)} s of audio, the meeting lasted ${wantSec.toFixed(1)} s; --force to continue`);
    }

    const lines = (readJson(path.join(folder, 'interview.json')).transcripts ?? []).filter((t) => t.speaker === 'interviewer');
    if (!lines.length) refuse('interview.json holds no interviewer transcript line');
    lines.sort((a, b) => a.timestamp_ms - b.timestamp_ms);

    // A final arrives after its words: it belongs to the last stretch of sound that began before it.
    const regions = soundRegions(wav.subarray(HEADER_BYTES));
    const items = [];
    let region = null, r = 0, withoutAudio = 0;
    for (const line of lines) {
        if (!Number.isFinite(line.timestamp_ms)) refuse('an interviewer line in interview.json has no timestamp_ms');
        const at = (line.timestamp_ms - manifest.startTimeMs) / 1000;
        while (r < regions.length && regions[r][0] < at) region = regions[r++];
        const own = region && at - region[1] <= STALE_SEC ? region : null;
        const last = items[items.length - 1];
        if (own && last && last.region === own) { last.q += ` ${line.content}`; continue; }
        if (!own) withoutAudio++;
        items.push({ region: own, q: String(line.content), startSec: round(own ? own[0] : Math.max(0, at)), clipSecs: own ? round(own[1] - own[0]) : 0 });
    }

    const timeline = items.map(({ q, startSec, clipSecs, region: own }, i) => ({
        id: `A${String(i + 1).padStart(2, '0')}`, level: 'replay', topic: 'replay', kind: 'spoken', q, startSec, clipSecs,
        needsHandCheck: true, ...(own ? {} : { noAudio: true }),
    }));
    const bank = timeline.map((it, i) => ({
        id: it.id, level: it.level, topic: it.topic, q: it.q,
        gapMs: Math.max(0, Math.round(((timeline[i + 1]?.startSec ?? wavSec) - it.startSec - it.clipSecs) * 1000)),
    }));

    fs.mkdirSync(outDir, { recursive: true });
    fs.copyFileSync(wavFile, path.join(outDir, 'replay.wav'));
    fs.writeFileSync(path.join(outDir, 'interview60.timeline.json'),
        JSON.stringify({ draft: true, needsHandCheck: true, meetingId: manifest.meetingId, items: timeline }, null, 1));
    fs.writeFileSync(path.join(outDir, 'replay.questions.draft.mjs'),
        `// DRAFT - NEEDS A HAND CHECK: transcriber text from an archived interview, not verified question texts.\nexport const INTERVIEW = ${JSON.stringify(bank, null, 2)};\n`);
    return { items: timeline.length, lines: lines.length, withoutAudio, wavSec, longItems: timeline.filter((it) => it.clipSecs > 60).length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    const args = process.argv.slice(2);
    const out = args.indexOf('--out');
    const outDir = out >= 0 ? args[out + 1] : undefined;
    const folder = args.find((a, i) => !a.startsWith('--') && (out < 0 || i !== out + 1));
    if (!folder || !outDir || outDir.startsWith('--')) { console.error('usage: node archiveReplay.mjs <archive folder> --out <dir> [--force]'); process.exit(2); }
    try {
        const s = buildReplay(folder, outDir, { force: args.includes('--force') });
        console.log(`DRAFT written to ${outDir}: items=${s.items} finalLines=${s.lines} withoutAudio=${s.withoutAudio} over60s=${s.longItems} wavSec=${s.wavSec.toFixed(1)}. Check the texts by hand before grading.`);
    } catch (e) {
        console.error(`REFUSED: ${e.message}`);
        process.exit(2);
    }
}
