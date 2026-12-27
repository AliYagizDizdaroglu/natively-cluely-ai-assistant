import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPrivateRoster, unsafePlace, runsDirFor, cvMayBeLoaded } from './privateRoster.mjs';

/** Fixtures are made up and live in the temp folder; the real CV folder is never read here. */
let tmp: string;
beforeAll(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'private-roster-')); });
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

function wav(rate = 24000) {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + 4800, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(4800, 40);
    return Buffer.concat([h, Buffer.alloc(4800)]);
}

const cvItems = () => [1, 2, 3, 4, 5].map((n) => ({
    id: `CV0${n}`, q: `made up fixture line ${n}`, level: 'main', gapMs: 26000, group: 'cv', cvKind: n === 4 ? 'honesty' : 'technical', ...(n <= 4 ? { standard: true } : {}),
}));

function folder(name: string, items: unknown = cvItems(), at = tmp) {
    const d = path.join(at, name);
    fs.mkdirSync(path.join(d, 'clips'), { recursive: true });
    fs.writeFileSync(path.join(d, 'roster.json'), typeof items === 'string' ? items : JSON.stringify(items));
    if (Array.isArray(items)) for (const i of items) fs.writeFileSync(path.join(d, 'clips', `${path.basename(String((i as any).id))}.wav`), wav());
    return d;
}

describe('loadPrivateRoster', () => {
    it('loads a good folder, marks every item private and names its clip', () => {
        const d = folder('good');
        const items = loadPrivateRoster(d, 'CV');
        expect(items.map((i: any) => i.id)).toEqual(['CV01', 'CV02', 'CV03', 'CV04', 'CV05']);
        expect(items.every((i: any) => i.private === true && i.group === 'cv')).toBe(true);
        expect(fs.existsSync(items[0].clip)).toBe(true);
    });

    it('refuses an unset variable, naming it', () => {
        expect(() => loadPrivateRoster(undefined, 'CV')).toThrow(/NATIVELY_CV_DIR is not set/);
        expect(() => loadPrivateRoster('  ', '')).toThrow(/NATIVELY_SEALED_DIR is not set/);
    });

    it('refuses a folder inside a git checkout, the lab or OneDrive', () => {
        const repo = path.join(tmp, 'checkout');
        fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
        expect(() => loadPrivateRoster(folder('cv', cvItems(), repo), 'CV')).toThrow(/inside a git checkout/);
        expect(() => loadPrivateRoster(folder('cv', cvItems(), path.join(tmp, 'natively-lab', 'sp')), 'CV')).toThrow(/inside the lab/);
        expect(() => loadPrivateRoster(folder('cv', cvItems(), path.join(tmp, 'OneDrive - x')), 'CV')).toThrow(/inside OneDrive/);
        expect(unsafePlace(path.join(__dirname, 'not-made-yet'))).toMatch(/git checkout|OneDrive/);
    });

    it('refuses a missing clip, naming the id', () => {
        const d = folder('noclip');
        fs.rmSync(path.join(d, 'clips', 'CV03.wav'));
        expect(() => loadPrivateRoster(d, 'CV')).toThrow(/CV03: clip missing/);
    });

    it('refuses a clip that is not 24 kHz mono 16-bit', () => {
        const d = folder('rate');
        fs.writeFileSync(path.join(d, 'clips', 'CV02.wav'), wav(16000));
        expect(() => loadPrivateRoster(d, 'CV')).toThrow(/CV02: clip is not 24 kHz mono 16-bit/);
    });

    it('refuses a bad or repeated id', () => {
        for (const bad of ['CV31', 'CV00', 'CV7', 'XX01', 'CV01/../x']) {
            const items = cvItems(); items[4].id = bad;
            expect(() => loadPrivateRoster(folder(`id-${bad.replace(/\W/g, '_')}`, items), 'CV'), bad).toThrow(/bad id/);
        }
        const twice = cvItems(); twice[4].id = 'CV01';
        expect(() => loadPrivateRoster(folder('twice', twice), 'CV')).toThrow(/CV01: id used twice/);
    });

    it('refuses anything but exactly 4 standard CV items, one of them honesty', () => {
        const three = cvItems(); delete (three[0] as any).standard;
        expect(() => loadPrivateRoster(folder('three', three), 'CV')).toThrow(/exactly 4 standard/);
        const five = cvItems(); (five[4] as any).standard = true;
        expect(() => loadPrivateRoster(folder('five', five), 'CV')).toThrow(/exactly 4 standard/);
        const noHonesty = cvItems(); noHonesty[3].cvKind = 'technical';
        expect(() => loadPrivateRoster(folder('nohon', noHonesty), 'CV')).toThrow(/honesty/);
    });

    it('takes a sealed set: any plain id, no standard rule', () => {
        const d = folder('sealed', [{ id: 'SA01', q: 'made up', level: 'main', gapMs: 22000 }]);
        expect(loadPrivateRoster(d, '').map((i: any) => i.id)).toEqual(['SA01']);
    });

    it('never quotes the content in a refusal', () => {
        // a parser error that quotes its input, as Node's does for a bare word
        const d = folder('broken', '[{"q": SENTINEL}]');
        expect(() => loadPrivateRoster(d, 'CV')).toThrow(/roster\.json is not valid JSON/);
        try { loadPrivateRoster(d, 'CV'); } catch (e: any) { expect(e.message).not.toContain('SENTIN'); }
    });
});

describe('cvMayBeLoaded — only a log that shows it was off lets text out', () => {
    const start = '=== Natively session started 2026-12-27T08:00:00.000Z ===\n';
    it('is false for a whole app log with no sign of the CV', () => {
        expect(cvMayBeLoaded(start + 'x [LOG] [Main] dispatch: answer\n', '')).toBe(false);
    });
    it('is true for every sign that it was on', () => {
        for (const line of ['[KnowledgeOrchestrator] Knowledge mode ENABLED', '[AppState] Custom notes restored', '[LLMHelper] <user_context> appended to the system prompt (9 chars)', '[ModesManager] mode context injected custom=no files=1']) {
            expect(cvMayBeLoaded(start + line + '\n', ''), line).toBe(true);
        }
        for (const block of ['<reference_file name="x">', '<user_context>']) expect(cvMayBeLoaded(start, block), block).toBe(true);
    });
    it('is true where it cannot be told: no log, a rotated log without the header, a header that is only quoted later', () => {
        for (const log of ['', undefined, 'x [LOG] [Main] dispatch: answer\n', 'heard: ' + start]) expect(cvMayBeLoaded(log as any, ''), String(log)).toBe(true);
    });
});

describe('the loader refuses what would only fail later', () => {
    it('a clip with a header and no sound', () => {
        const d = folder('silent');
        const h = wav().subarray(0, 44); h.writeUInt32LE(0, 40);
        fs.writeFileSync(path.join(d, 'clips', 'CV02.wav'), h);
        expect(() => loadPrivateRoster(d, 'CV')).toThrow(/CV02: clip has no sound/);
    });
    it('a clips folder that is a link into a checkout', () => {
        const d = folder('linked');
        const repo = path.join(tmp, 'other-checkout');
        fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
        fs.renameSync(path.join(d, 'clips'), path.join(repo, 'clips'));
        fs.symlinkSync(path.join(repo, 'clips'), path.join(d, 'clips'), 'junction');
        expect(() => loadPrivateRoster(d, 'CV')).toThrow(/inside a git checkout/);
    });
    it('a parent that is not asked earlier, or a standard item whose parent is not standard', () => {
        const gone = cvItems(); (gone[1] as any).parent = 'CV09';
        expect(() => loadPrivateRoster(folder('noparent', gone), 'CV')).toThrow(/CV02: parent CV09/);
        const later = cvItems(); (later[0] as any).parent = 'CV02';
        expect(() => loadPrivateRoster(folder('laterparent', later), 'CV')).toThrow(/CV01: parent CV02/);
        const out = cvItems(); delete (out[0] as any).standard; (out[4] as any).standard = true; (out[1] as any).parent = 'CV01';
        expect(() => loadPrivateRoster(folder('stdparent', out), 'CV')).toThrow(/CV02: parent CV01 is not one of the standard items/);
    });
    it('a screenshot item without a page', () => {
        const items = cvItems(); Object.assign(items[0], { kind: 'screenshot', problem: 'NOPE' });
        expect(() => loadPrivateRoster(folder('nopage', items), 'CV')).toThrow(/CV01: no page/);
    });
    it('and marks a sealed set as sealed', () => {
        const d = folder('sealedmark', [{ id: 'SA01', q: 'made up', level: 'main', gapMs: 22000 }]);
        expect(loadPrivateRoster(d, '')[0].sealed).toBe(true);
        expect(loadPrivateRoster(folder('cvnotsealed'), 'CV')[0].sealed).toBeUndefined();
    });
});

describe('runsDirFor — a run with private items never lands in a checkout, the lab or OneDrive', () => {
    const pub = path.join(__dirname, 'interview60.runs');
    it('keeps the public folder for a public run, and honours the override', () => {
        expect(runsDirFor(pub, false, {})).toBe(pub);
        expect(runsDirFor(pub, false, { NATIVELY_I60_RUNS_DIR: tmp })).toBe(path.resolve(tmp));
    });
    it('defaults a private run to <private>/runs', () => {
        expect(runsDirFor(pub, true, { NATIVELY_PRIVATE_DIR: tmp })).toBe(path.join(tmp, 'runs'));
    });
    it('refuses an override inside a checkout for a private run', () => {
        expect(() => runsDirFor(pub, true, { NATIVELY_I60_RUNS_DIR: pub })).toThrow(/must not be kept there/);
    });
});
