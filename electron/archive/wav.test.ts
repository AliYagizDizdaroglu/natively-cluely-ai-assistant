import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { wavHeader, fixWavHeader } from './wav';

let dir: string;
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wav-')); });
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('wavHeader', () => {
    it('writes every field at its offset', () => {
        const h = wavHeader(32000);
        expect(h.length).toBe(44);
        expect(h.toString('ascii', 0, 4)).toBe('RIFF');
        expect(h.readUInt32LE(4)).toBe(36 + 32000);
        expect(h.toString('ascii', 8, 12)).toBe('WAVE');
        expect(h.toString('ascii', 12, 16)).toBe('fmt ');
        expect(h.readUInt32LE(16)).toBe(16);
        expect(h.readUInt16LE(20)).toBe(1);
        expect(h.readUInt16LE(22)).toBe(1);
        expect(h.readUInt32LE(24)).toBe(16000);
        expect(h.readUInt32LE(28)).toBe(32000);
        expect(h.readUInt16LE(32)).toBe(2);
        expect(h.readUInt16LE(34)).toBe(16);
        expect(h.toString('ascii', 36, 40)).toBe('data');
        expect(h.readUInt32LE(40)).toBe(32000);
    });
});

describe('fixWavHeader', () => {
    it('repairs a header written with size 0 and truncates an odd trailing byte', async () => {
        const f = path.join(dir, 'a.wav');
        fs.writeFileSync(f, Buffer.concat([wavHeader(0), Buffer.alloc(1001, 7)]));
        expect(await fixWavHeader(f)).toEqual({ dataBytes: 1000, repaired: true });
        const b = fs.readFileSync(f);
        expect(b.length).toBe(1044);
        expect(b.readUInt32LE(40)).toBe(1000);
        expect(b.readUInt32LE(4)).toBe(1036);
        expect(await fixWavHeader(f)).toEqual({ dataBytes: 1000, repaired: false });
    });
    it('refuses a short file and a non-RIFF file', async () => {
        const s = path.join(dir, 'short.wav');
        fs.writeFileSync(s, Buffer.alloc(10));
        await expect(fixWavHeader(s)).rejects.toThrow();
        const n = path.join(dir, 'notriff.wav');
        fs.writeFileSync(n, Buffer.alloc(100));
        await expect(fixWavHeader(n)).rejects.toThrow();
    });
});
