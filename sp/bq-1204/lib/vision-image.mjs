// bq-1204 vision: the app's own screenshot transform (electron/LLMHelper.ts:958-965 processImageForVision): sharp, fit inside
// 1280x1280, no enlargement, JPEG quality 80, sent as data:image/jpeg. sharp comes from MAIN's node_modules (read-only).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { MAIN } from './app-chain.mjs';

export const loadSharp = (main = MAIN) => createRequire(`${main}/package.json`)('sharp');
export async function toAppJpeg(pngBuffer, sharp) {
  const buf = await sharp(pngBuffer).resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, width: meta.width, height: meta.height, bytes: buf.length, dataUri: `data:image/jpeg;base64,${buf.toString('base64')}` };
}
// vision/img/<id>.png -> vision/img-app/<id>.jpg (+ sizes.json): what the model is actually shown.
export async function convertAll({ imgDir, outDir, sharp, ids }) {
  fs.mkdirSync(outDir, { recursive: true }); const rows = [];
  for (const id of ids) {
    const png = fs.readFileSync(path.join(imgDir, `${id}.png`)), r = await toAppJpeg(png, sharp);
    fs.writeFileSync(path.join(outDir, `${id}.jpg`), r.buf); rows.push({ id, width: r.width, height: r.height, bytes: r.bytes, srcBytes: png.length });
  }
  fs.writeFileSync(path.join(outDir, 'sizes.json'), JSON.stringify(rows, null, 1)); return rows;
}
