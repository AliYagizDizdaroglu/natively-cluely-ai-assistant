/**
 * Loader for content that must never reach the public repo: the CV round, the sealed sets and the CV part of testset3.
 * Nothing here prints question text; a refusal names the folder or the id only.
 */
import fs from 'node:fs';
import path from 'node:path';

export const privateRoot = (env = process.env) => env.NATIVELY_PRIVATE_DIR?.trim() || 'C:/Users/sotka/natively-private';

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

/** Format of a clip from its header: the builder concatenates the PCM as it is. */
function clipIsRight(file) {
    const h = Buffer.alloc(44);
    const fd = fs.openSync(file, 'r');
    try { fs.readSync(fd, h, 0, 44, 0); } finally { fs.closeSync(fd); }
    return h.toString('ascii', 0, 4) === 'RIFF' && h.readUInt16LE(20) === 1 && h.readUInt16LE(22) === 1 && h.readUInt32LE(24) === 24000 && h.readUInt16LE(34) === 16;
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
    const out = items.map((it, n) => {
        const id = it?.id;
        if (typeof id !== 'string' || !idShape.test(id)) throw new Error(`${file}: bad id at position ${n + 1}`);
        if (seen.has(id)) throw new Error(`${file}: ${id}: id used twice`);
        seen.add(id);
        if (typeof it.q !== 'string' || !it.q.trim() || !Number.isFinite(it.gapMs) || it.gapMs < 0) throw new Error(`${file}: ${id}: needs a question and a gapMs`);
        const clip = path.join(root, 'clips', `${id}.wav`);
        if (!fs.existsSync(clip)) throw new Error(`${id}: clip missing (${clip})`);
        if (!clipIsRight(clip)) throw new Error(`${id}: clip is not 24 kHz mono 16-bit (${clip})`);
        return { level: 'main', ...it, ...(it.parent && !it.chain ? { chain: it.parent } : {}), ...(prefix === 'CV' ? { group: 'cv' } : {}), private: true, clip };
    });
    if (prefix === 'CV') {
        const std = out.filter((i) => i.standard === true);
        if (std.length !== 4) throw new Error(`${file}: needs exactly 4 standard items, has ${std.length}`);
        if (std.filter((i) => i.cvKind === 'honesty').length !== 1) throw new Error(`${file}: exactly one standard item must be an honesty question`);
    }
    return out;
}

/** The run folder: the public one unless overridden; a run with private items goes outside the repo, the lab and OneDrive. */
export function runsDirFor(publicDir, hasPrivate, env = process.env) {
    const set = env.NATIVELY_I60_RUNS_DIR?.trim();
    const dir = set ? path.resolve(set) : hasPrivate ? path.join(privateRoot(env), 'runs') : publicDir;
    const why = hasPrivate ? unsafePlace(dir) : null;
    if (why) throw new Error(`the run folder ${dir} is ${why}, and this roster has private items: point NATIVELY_I60_RUNS_DIR outside it`);
    return dir;
}
