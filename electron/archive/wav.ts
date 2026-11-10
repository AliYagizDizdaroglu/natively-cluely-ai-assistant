import fs from 'fs';

// 16 kHz mono 16-bit PCM. The 32-bit data size caps a WAV at 4 GiB = 37.3 h at 32 000 B/s: unreachable for an interview.
const HEADER_BYTES = 44;

export function wavHeader(dataBytes: number): Buffer {
    const h = Buffer.alloc(HEADER_BYTES);
    h.write('RIFF', 0, 'ascii');
    h.writeUInt32LE(36 + dataBytes, 4);
    h.write('WAVE', 8, 'ascii');
    h.write('fmt ', 12, 'ascii');
    h.writeUInt32LE(16, 16);
    h.writeUInt16LE(1, 20);      // PCM
    h.writeUInt16LE(1, 22);      // mono
    h.writeUInt32LE(16000, 24);
    h.writeUInt32LE(32000, 28);  // byte rate
    h.writeUInt16LE(2, 32);      // block align
    h.writeUInt16LE(16, 34);
    h.write('data', 36, 'ascii');
    h.writeUInt32LE(dataBytes, 40);
    return h;
}

// Sets both sizes from the file size (the writer leaves them 0 while recording). Idempotent.
export async function fixWavHeader(file: string): Promise<{ dataBytes: number; repaired: boolean }> {
    const fh = await fs.promises.open(file, 'r+');
    try {
        const size = (await fh.stat()).size;
        if (size < HEADER_BYTES) throw new Error(`${file} is ${size} bytes, shorter than a WAV header`);
        const head = Buffer.alloc(HEADER_BYTES);
        await fh.read(head, 0, HEADER_BYTES, 0);
        if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WAVE') {
            throw new Error(`${file} does not start with a RIFF/WAVE header`);
        }
        let dataBytes = size - HEADER_BYTES;
        if (dataBytes % 2 === 1) {
            dataBytes -= 1;
            await fh.truncate(HEADER_BYTES + dataBytes);
        }
        const repaired = head.readUInt32LE(40) !== dataBytes;
        const sizes = Buffer.alloc(4);
        sizes.writeUInt32LE(36 + dataBytes, 0);
        await fh.write(sizes, 0, 4, 4);
        sizes.writeUInt32LE(dataBytes, 0);
        await fh.write(sizes, 0, 4, 40);
        return { dataBytes, repaired };
    } finally {
        await fh.close();
    }
}
