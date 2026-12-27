import fs from 'fs';
import path from 'path';

// Which commit and which build the running app is, for the archive manifest. fs + path only (no git binary):
// resolves a plain checkout and a git worktree (.git is a file pointing at the real gitdir).

const read = (file: string): string | null => {
    try { return fs.readFileSync(file, 'utf8').trim(); } catch { return null; }
};

// The checkout's gitdir and common dir (they differ in a worktree), or why they cannot be found.
function gitDirs(appPath: string): { gitdir: string; commondir: string } | { error: string } {
    const dotGit = path.join(appPath, '.git');
    let gitdir = dotGit;
    let commondir = dotGit;
    let st: fs.Stats;
    try { st = fs.statSync(dotGit); } catch { return { error: `unknown (${dotGit} missing)` }; }
    if (st.isFile()) {
        const m = /^gitdir:\s*(.+)$/m.exec(read(dotGit) ?? '');
        if (!m) return { error: `unknown (${dotGit} has no gitdir line)` };
        gitdir = path.resolve(appPath, m[1].trim());
        const cd = read(path.join(gitdir, 'commondir'));
        commondir = cd ? path.resolve(gitdir, cd) : gitdir;
    }
    return { gitdir, commondir };
}

/** When HEAD last moved (commit, checkout, merge): the time of the last reflog entry, or null. */
export function readHeadMovedAt(appPath: string): string | null {
    const dirs = gitDirs(appPath);
    if ('error' in dirs) return null;
    const last = read(path.join((dirs as { gitdir: string }).gitdir, 'logs', 'HEAD'))?.split('\n').pop();
    const m = last ? /> (\d+) [+-]\d{4}(\t|$)/.exec(last) : null;
    return m ? new Date(Number(m[1]) * 1000).toISOString() : null;
}

export function readAppCommit(appPath: string): string {
    const dirs = gitDirs(appPath);
    if ('error' in dirs) return (dirs as { error: string }).error;
    const { gitdir, commondir } = dirs as { gitdir: string; commondir: string };
    const headFile = path.join(gitdir, 'HEAD');
    const head = read(headFile);
    if (head === null) return `unknown (${headFile} missing)`;
    if (/^[0-9a-f]{40}$/.test(head)) return head;
    const ref = /^ref:\s*(.+)$/.exec(head)?.[1].trim();
    if (!ref) return `unknown (${headFile} is neither a sha nor a ref)`;
    for (const dir of [gitdir, commondir]) {
        const v = read(path.join(dir, ref));
        if (v && /^[0-9a-f]{40}$/.test(v)) return v;
    }
    const packed = read(path.join(commondir, 'packed-refs'));
    if (packed !== null) {
        for (const line of packed.split(/\r?\n/)) {
            const m = /^([0-9a-f]{40}) (.+)$/.exec(line);
            if (m && m[2] === ref) return m[1];
        }
    }
    return `unknown (ref ${ref} not found under ${gitdir} or ${commondir}, nor in packed-refs)`;
}

export function readDistBuiltAt(appPath: string): string | null {
    try {
        return fs.statSync(path.join(appPath, 'dist-electron', 'electron', 'main.js')).mtime.toISOString();
    } catch {
        return null;
    }
}

/** Which code is running, read ONCE at start: other sessions commit and rebuild in the same checkout during a meeting. */
export function readBuildInfo(appPath: string): { commit: string; distBuiltAt: string | null; headMovedAt: string | null; buildOlderThanHead: boolean | null } {
    const distBuiltAt = readDistBuiltAt(appPath);
    const headMovedAt = readHeadMovedAt(appPath);
    const buildOlderThanHead = distBuiltAt && headMovedAt ? distBuiltAt < headMovedAt : null; // ISO strings sort by time
    return { commit: readAppCommit(appPath), distBuiltAt, headMovedAt, buildOlderThanHead };
}
