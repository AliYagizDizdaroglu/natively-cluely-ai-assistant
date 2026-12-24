import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { readAppCommit, readDistBuiltAt, readHeadMovedAt, readBuildInfo } from './appInfo';

const SHA1 = 'a'.repeat(40);
const SHA2 = 'b'.repeat(40);
const SHA3 = 'c'.repeat(40);
const SHA4 = 'd'.repeat(40);

let root: string;
const mk = (...p: string[]) => { const d = path.join(root, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
beforeAll(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'appinfo-')); });
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('readAppCommit', () => {
    it('main checkout with a loose ref', () => {
        const app = mk('loose');
        fs.mkdirSync(path.join(app, '.git', 'refs', 'heads'), { recursive: true });
        fs.writeFileSync(path.join(app, '.git', 'HEAD'), 'ref: refs/heads/main\n');
        fs.writeFileSync(path.join(app, '.git', 'refs', 'heads', 'main'), SHA1 + '\n');
        expect(readAppCommit(app)).toBe(SHA1);
    });

    it('main checkout with packed-refs only', () => {
        const app = mk('packed');
        fs.mkdirSync(path.join(app, '.git'), { recursive: true });
        fs.writeFileSync(path.join(app, '.git', 'HEAD'), 'ref: refs/heads/feat/x\n');
        fs.writeFileSync(path.join(app, '.git', 'packed-refs'), `# pack-refs\n${SHA2} refs/heads/other\n${SHA3} refs/heads/feat/x\n`);
        expect(readAppCommit(app)).toBe(SHA3);
    });

    it('a worktree: .git file + commondir, ref in the common dir', () => {
        const common = mk('main', '.git');
        fs.mkdirSync(path.join(common, 'refs', 'heads'), { recursive: true });
        fs.writeFileSync(path.join(common, 'refs', 'heads', 'wt-branch'), SHA4 + '\n');
        const gitdir = mk('main', '.git', 'worktrees', 'wt');
        fs.writeFileSync(path.join(gitdir, 'HEAD'), 'ref: refs/heads/wt-branch\n');
        fs.writeFileSync(path.join(gitdir, 'commondir'), '../..\n');
        const app = mk('wt-app');
        fs.writeFileSync(path.join(app, '.git'), `gitdir: ${gitdir}\n`);
        expect(readAppCommit(app)).toBe(SHA4);
    });

    it('detached HEAD', () => {
        const app = mk('detached');
        fs.mkdirSync(path.join(app, '.git'), { recursive: true });
        fs.writeFileSync(path.join(app, '.git', 'HEAD'), SHA2 + '\n');
        expect(readAppCommit(app)).toBe(SHA2);
    });

    it('a missing ref, a missing HEAD and a missing .git say which', () => {
        const app = mk('missingref');
        fs.mkdirSync(path.join(app, '.git'), { recursive: true });
        fs.writeFileSync(path.join(app, '.git', 'HEAD'), 'ref: refs/heads/gone\n');
        expect(readAppCommit(app)).toMatch(/^unknown \(.*refs\/heads\/gone.*\)$/);
        const nohead = mk('nohead');
        fs.mkdirSync(path.join(nohead, '.git'), { recursive: true });
        expect(readAppCommit(nohead)).toMatch(/^unknown \(.*HEAD.*\)$/);
        expect(readAppCommit(mk('nogit'))).toMatch(/^unknown \(.*\.git.*\)$/);
    });
});

describe('readDistBuiltAt', () => {
    it('ISO mtime of dist-electron/electron/main.js, null without it', () => {
        const app = mk('dist');
        expect(readDistBuiltAt(app)).toBeNull();
        const f = path.join(mk('dist', 'dist-electron', 'electron'), 'main.js');
        fs.writeFileSync(f, '');
        const t = new Date('2026-11-10T10:00:00.000Z');
        fs.utimesSync(f, t, t);
        expect(readDistBuiltAt(app)).toBe('2026-11-10T10:00:00.000Z');
    });
});

describe('readHeadMovedAt', () => {
    it('the time of the last HEAD reflog entry, through a worktree .git file; null without one', () => {
        const gitdir = mk('reflog-main', '.git', 'worktrees', 'r');
        const app = mk('reflog-app');
        fs.writeFileSync(path.join(app, '.git'), `gitdir: ${gitdir}\n`);
        expect(readHeadMovedAt(app)).toBeNull();
        fs.mkdirSync(path.join(gitdir, 'logs'));
        fs.writeFileSync(path.join(gitdir, 'logs', 'HEAD'),
            `${SHA1} ${SHA2} A B <a@b.c> 1700000000 +0300\tcommit: one\n${SHA2} ${SHA3} A B <a@b.c> 1800000000 +0300\tcommit: two 1 +0000\n`);
        expect(readHeadMovedAt(app)).toBe(new Date(1800000000_000).toISOString());
    });
});

describe('readBuildInfo', () => {
    it('flags a build older than the last HEAD move; null when either time is unknown', () => {
        const app = mk('buildinfo');
        expect(readBuildInfo(app).buildOlderThanHead).toBeNull();
        fs.mkdirSync(path.join(app, '.git', 'logs'), { recursive: true });
        fs.writeFileSync(path.join(app, '.git', 'HEAD'), SHA1);
        fs.writeFileSync(path.join(app, '.git', 'logs', 'HEAD'), `${SHA2} ${SHA1} A <a@b.c> 1800000000 +0000\tcommit: x\n`);
        const main = path.join(mk('buildinfo', 'dist-electron', 'electron'), 'main.js');
        fs.writeFileSync(main, '');
        const at = (s: number) => { fs.utimesSync(main, new Date(s * 1000), new Date(s * 1000)); return readBuildInfo(app); };
        expect(at(1700000000)).toMatchObject({ commit: SHA1, buildOlderThanHead: true });
        expect(at(1900000000).buildOlderThanHead).toBe(false);
    });
});
