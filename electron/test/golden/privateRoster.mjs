/**
 * Loader for content that must never reach the public repo: the CV round, the sealed sets and the CV part of testset3.
 * Nothing here prints question text; a refusal names the folder or the id only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { CODING } from './problems.coding.mjs';
import { SCREENS } from './testset3.screens.mjs';

export const privateRoot = (env = process.env) => env.NATIVELY_PRIVATE_DIR?.trim() || 'C:/Users/sotka/natively-private';

/**
 * May the app have answered with the CV (or other personal context) in front of it? Then no answer, heard, prompt or grader
 * text of the run goes into a file of a repo or the lab: ids, verdicts, counts and times only. Fails closed: only a whole app
 * log (it starts with its session header; a rotated one has lost it) with no sign of the context says no.
 * `prompts` is the run's captured prompt log: a second sign of a mode's custom context and reference files, whose app log
 * line (ModesManager) only builds from 27 Dec on write.
 */
export const cvMayBeLoaded = (dbg, prompts = '') => !String(dbg ?? '').startsWith('=== Natively session started')
    || /Knowledge mode ENABLED|Custom notes restored|<user_context> appended|mode context injected/.test(dbg)
    || /<reference_file|<user_context>/.test(prompts);

/** Why private content may not live in `dir`, or null. A folder that does not exist yet is judged by its path and its parents. */
export function unsafePlace(dir) {
    let real = path.resolve(dir);
    try { real = fs.realpathSync.native(real); } catch { /* not made yet */ }
    const parts = real.split(/[\\/]/);
    for (let d = real; ; d = path.dirname(d)) {
        if (fs.existsSync(path.join(d, '.git'))) return 'inside a git checkout';
        if (path.dirname(d) === d) break;
    }
    if (parts.some((p) => p.toLowerCase() === 'natively-lab')) return 'inside the lab';
    if (parts.some((p) => /^onedrive/i.test(p))) return 'inside OneDrive';
    return null;
}

/** What is wrong with a clip, or null: the builder concatenates the PCM of its data chunk as it is. */
function clipFault(file) {
    const b = fs.readFileSync(file);
    const right = b.length >= 44 && b.toString('ascii', 0, 4) === 'RIFF' && b.readUInt16LE(20) === 1 && b.readUInt16LE(22) === 1 && b.readUInt32LE(24) === 24000 && b.readUInt16LE(34) === 16;
    if (!right) return 'is not 24 kHz mono 16-bit';
    const at = b.indexOf(Buffer.from('data', 'ascii'), 12);
    return at >= 0 && b.length >= at + 8 && Math.min(b.readUInt32LE(at + 4), b.length - at - 8) > 0 ? null : 'has no sound';
}

/** The items of one private folder. `prefix` 'CV' adds the CV rules (ids CV01-CV30, exactly 4 standard items); '' is a sealed set. */
export function loadPrivateRoster(dir, prefix) {
    const variable = prefix === 'CV' ? 'NATIVELY_CV_DIR' : 'NATIVELY_SEALED_DIR';
    if (!dir?.trim()) throw new Error(`${variable} is not set`);
    const root = path.resolve(dir.trim());
    const why = unsafePlace(root);
    if (why) throw new Error(`${variable}=${root} is ${why}: private content must live outside it`);
    const file = path.join(root, 'roster.json');
    if (!fs.existsSync(file)) throw new Error(`no roster.json in ${root}`);
    let items;
    // The parser's own message quotes the file, so it is not passed on.
    try { items = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error(`${file}: roster.json is not valid JSON`); }
    if (items && !Array.isArray(items)) items = items.items;
    if (!Array.isArray(items) || !items.length) throw new Error(`${file}: no items`);
    const idShape = prefix === 'CV' ? /^CV(0[1-9]|[12]\d|30)$/ : /^[A-Za-z][A-Za-z0-9_-]{0,15}$/;
    const seen = new Set();
    const clips = path.join(root, 'clips');
    const whyClips = unsafePlace(clips);   // a link can lead back into a repo
    if (whyClips) throw new Error(`${clips} is ${whyClips}: private content must live outside it`);
    const out = items.map((it, n) => {
        const id = it?.id;
        if (typeof id !== 'string' || !idShape.test(id)) throw new Error(`${file}: bad id at position ${n + 1}`);
        if (seen.has(id)) throw new Error(`${file}: ${id}: id used twice`);
        seen.add(id);
        if (typeof it.q !== 'string' || !it.q.trim() || !Number.isFinite(it.gapMs) || it.gapMs < 0) throw new Error(`${file}: ${id}: needs a question and a gapMs`);
        const clip = path.join(clips, `${id}.wav`);
        if (!fs.existsSync(clip)) throw new Error(`${id}: clip missing (${clip})`);
        const fault = clipFault(clip);
        if (fault) throw new Error(`${id}: clip ${fault} (${clip})`);
        if (it.kind === 'screenshot' && ![...CODING, ...SCREENS].some((p) => p.id === it.problem)) throw new Error(`${file}: ${id}: no page for its screenshot problem`);
        return { level: 'main', ...it, ...(it.parent && !it.chain ? { chain: it.parent } : {}), ...(prefix === 'CV' ? { group: 'cv' } : { sealed: true }), private: true, clip };
    });
    out.forEach((i, n) => {
        if (i.parent && !out.slice(0, n).some((p) => p.id === i.parent)) throw new Error(`${file}: ${i.id}: parent ${i.parent} is not asked before it`);
    });
    if (prefix === 'CV') {
        const std = out.filter((i) => i.standard === true);
        if (std.length !== 4) throw new Error(`${file}: needs exactly 4 standard items, has ${std.length}`);
        if (std.filter((i) => i.cvKind === 'honesty').length !== 1) throw new Error(`${file}: exactly one standard item must be an honesty question`);
        // testset3 takes the standard items alone, so their parents must be among them.
        const lost = std.find((i) => i.parent && !std.some((p) => p.id === i.parent));
        if (lost) throw new Error(`${file}: ${lost.id}: parent ${lost.parent} is not one of the standard items`);
    }
    return out;
}

/** The run folder: the public one unless overridden; a private run (roster.mjs PRIVATE_RUN) goes outside the repo, the lab and OneDrive. */
export function runsDirFor(publicDir, privateRun, env = process.env) {
    const set = env.NATIVELY_I60_RUNS_DIR?.trim();
    const dir = set ? path.resolve(set) : privateRun ? path.join(privateRoot(env), 'runs') : publicDir;
    const why = privateRun ? unsafePlace(dir) : null;
    if (why) throw new Error(`the run folder ${dir} is ${why}, and the app's text of this roster must not be kept there: point NATIVELY_I60_RUNS_DIR outside it`);
    return dir;
}
