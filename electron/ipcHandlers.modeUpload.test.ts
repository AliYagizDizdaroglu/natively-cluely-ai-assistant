// @vitest-environment node
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import Module from 'module';

// The REAL modes:upload-reference-file handler with the real pdf-parse and a made-up PDF. Faked: the file dialog, and the two
// modules the handler require()s that need the app around them (the licence check and the mode store).
const handlers = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => any>());
const picked = vi.hoisted(() => ({ file: '' }));

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false },
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [picked.file] }) },
    ipcMain: { handle: (channel: string, listener: any) => { handlers.set(channel, listener); }, removeHandler: vi.fn(), on: vi.fn() },
}));

import { initializeIpcHandlers } from './ipcHandlers';

/** A one-page PDF holding `text` (no parentheses or backslashes), with a correct xref table. */
function tinyPdf(text: string): Buffer {
    const stream = `BT /F1 12 Tf 20 100 Td (${text}) Tj ET`;
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
    const xref = pdf.length;
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(pdf, 'latin1');
}

describe('modes:upload-reference-file', () => {
    const load = (Module as any)._load;
    const added: any[] = [];
    let dir: string;

    beforeAll(() => {
        (Module as any)._load = function (request: string, ...rest: unknown[]) {
            if (request.endsWith('services/LicenseManager')) return { LicenseManager: { getInstance: () => ({ isPremium: () => true }) } };
            if (request === './services/ModesManager') return { ModesManager: { getInstance: () => ({ addReferenceFile: (f: unknown) => { added.push(f); return f; } }) } };
            return load.call(this, request, ...rest);
        };
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mode-upload-'));
        initializeIpcHandlers({ getFadeManager: (): null => null } as any);
    });
    afterAll(() => { (Module as any)._load = load; fs.rmSync(dir, { recursive: true, force: true }); });

    const upload = async (name: string, data: Buffer | string) => {
        picked.file = path.join(dir, name);
        fs.writeFileSync(picked.file, data);
        return handlers.get('modes:upload-reference-file')!({}, 'mode-1');
    };

    it('stores the text of a PDF', async () => {
        const res = await upload('made-up.pdf', tinyPdf('Zebra quota is forty two'));
        expect(res.error).toBeUndefined();
        expect(res.success).toBe(true);
        expect(added.at(-1).content).toContain('Zebra quota is forty two');
        expect(added.at(-1).fileName).toBe('made-up.pdf');
    }, 30000);
    it('a broken PDF is refused with the reason, and nothing is stored', async () => {
        const before = added.length;
        const res = await upload('broken.pdf', 'not a pdf');
        expect(res.success).toBe(false);
        expect(res.error).toContain('Failed to parse PDF');
        expect(added.length).toBe(before);
    }, 30000);
    it('a text file is stored as it is', async () => {
        const res = await upload('notes.txt', 'plain notes');
        expect(res.success).toBe(true);
        expect(added.at(-1).content).toBe('plain notes');
    });
});
