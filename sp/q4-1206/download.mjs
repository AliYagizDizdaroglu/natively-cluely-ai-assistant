// q4-1206 night download: llama.cpp b13016 (CUDA 12.4) + Qwen4-35B-A3B UD-IQ2_XS (2 shards).
// Sequential, curl capped at 1.5 MB/s, resumable, SHA256 checked against the published digests.
// Writes status.json next to this script after every step. Prints names and sizes only.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEST = 'C:/Users/sotka/natively-models/dl-1206q4';
const HF = 'https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/UD-IQ2_XS/';
const FILES = [
  { name: 'llama-b13016-bin-win-cuda-12.4-x64.zip', size: 375832757,
    sha: '3fb8b03b561a9d03d70d824d34d0931977c910a1dceeebd336b707d93f1d44de',
    url: 'https://github.com/ggml-org/llama.cpp/releases/download/b13016/llama-b13016-bin-win-cuda-12.4-x64.zip' },
  { name: 'Qwen4-35B-A3B-UD-IQ2_XS-00001-of-00002.gguf', size: 12954108000,
    sha: 'cce1a248ac223b741c02c8acb73d50686ce45b9fd2f6ee803a97900217272569' },
  { name: 'Qwen4-35B-A3B-UD-IQ2_XS-00002-of-00002.gguf', size: 11520258240,
    sha: '419b93856e79a6f2338160d98d3b6b75042c57786af92c3010405b7b808dc4b4' },
];
mkdirSync(DEST, { recursive: true });
const status = { started: new Date().toISOString(), files: {} };
const save = () => writeFileSync(join(HERE, 'status.json'), JSON.stringify(status, null, 2));
const sha256 = (p) => new Promise((res, rej) => {
  const h = createHash('sha256');
  createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
});

for (const f of FILES) {
  const out = join(DEST, f.name);
  const url = f.url || HF + f.name;
  status.files[f.name] = { state: 'downloading', at: new Date().toISOString() };
  save();
  let ok = false;
  for (let attempt = 1; attempt <= 5 && !ok; attempt++) {
    const r = spawnSync('curl.exe', ['-L', '--fail', '-C', '-', '--limit-rate', '1500K', '--retry', '20',
      '--retry-delay', '30', '--retry-all-errors', '-o', out, url], { stdio: 'ignore' });
    const have = existsSync(out) ? statSync(out).size : 0;
    ok = have === f.size;
    status.files[f.name] = { state: ok ? 'downloaded' : 'retrying', attempt, curlExit: r.status, have, want: f.size };
    save();
  }
  if (!ok) { status.files[f.name].state = 'FAILED-size'; status.done = 'FAILED'; save(); process.exit(1); }
  status.files[f.name].state = 'hashing'; save();
  const got = await sha256(out);
  status.files[f.name] = { state: got === f.sha ? 'OK' : 'FAILED-sha', size: f.size, at: new Date().toISOString() };
  save();
  if (got !== f.sha) { status.done = 'FAILED'; save(); process.exit(1); }
}
status.done = 'OK';
status.finished = new Date().toISOString();
save();
