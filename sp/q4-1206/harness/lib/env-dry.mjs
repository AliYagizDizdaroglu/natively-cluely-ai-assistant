// bq-1204 DRY environment: the fake environment's virtual clock and fake models, but the REAL replay core (modes, filter chain,
// checks, detectors, block files, run.log) answering from deterministic fake clients. No GPU, no model, no Broadcast, no app.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { makeFakeEnv } from './env-fake.mjs';
import { makeReplayer, blockItems } from './replay.mjs';

const h = (s) => parseInt(crypto.createHash('sha1').update(s).digest('hex').slice(0, 6), 16);
const fakeClient = (kind) => ({ kind, async chat({ system, user, maxTokens, cachePrompt }) {
  await new Promise((r) => setTimeout(r, 1)); const k = h(user + String(maxTokens)), B = kind === 'llama';
  return { status: 'ok', ttft: (B ? 450 : 250) + (k % 80), total: 1500, raw: maxTokens <= 8 ? 'OK then.' : maxTokens === 1 ? 'A' : 'A pod is the smallest deployable unit in Kubernetes. A deployment manages replicas and rolling updates for pods.', finish: 'stop', thinkChars: 0,
    promptTokens: B ? (cachePrompt === false ? 5000 : 12) : 5000, promptMs: B ? 80 : (maxTokens <= 8 ? 6000 : 250), cachedTokens: B ? (cachePrompt === false ? 0 : 4988) : null, evalTokens: 40, evalMs: B ? 1000 : 1700 };
} });

export function makeDryEnv({ root, rosters, prompts, chain, scn = {} }) {
  const out = path.join(root, 'out'); fs.mkdirSync(out, { recursive: true });
  const env = makeFakeEnv({ ...scn });
  const S = env.S;
  env.log = (l) => { S.lines.push(l); fs.appendFileSync(path.join(root, 'run.log'), l + '\n'); };
  env.writeBlock = (id, header, records) => { S.blocks.push({ id, header, records }); fs.writeFileSync(path.join(out, `${id}.json`), JSON.stringify({ header, records })); };
  env.writeEvent = (e) => { S.events.push(e); fs.appendFileSync(path.join(out, 'events.jsonl'), JSON.stringify(e) + '\n'); };
  env.runBlock = async (block, ctx) => {
    const client = fakeClient(block.model === 'B' ? 'llama' : 'ollama');
    const cfg = { erDelayMs: 20, ovlDelayMs: 5, retryMs: 5, afterMs: 0, loadPeriodMs: 30 };
    if (block.mode === 'CODING') return { records: [{ id: 'two-sum', roster: 'coding', mode: 'CODING', status: 'ok', pass: true, reason: 'ok', spoken: '' }], voided: null, partial: false };
    const rp = makeReplayer({ client, prompts, rosters, post: chain.post, checks: chain.checks, clock: { now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) }, cfg });
    const r = await rp.runBlock(blockItems(block, rosters), ctx);
    S.t += (block.kind === 'speed' && block.ovl === false ? 10 : block.e) * 60000; S.samples.push({ t: S.t, mem: block.model === 'B' ? 9300 : 14100 });   // the virtual night advances by the block's expected minutes
    return r;
  };
  return env;
}
