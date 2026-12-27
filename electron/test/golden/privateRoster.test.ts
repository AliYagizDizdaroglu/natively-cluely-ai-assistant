import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadPrivateRoster, unsafePlace, runsDirFor } from './privateRoster.mjs';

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
        expect(() => runsDirFor(pub, true, { NATIVELY_I60_RUNS_DIR: pub })).toThrow(/private items/);
    });
});
