// q4-1206: list records whose first word is > 8,333 ms (numbers only): block, position in block, id, ttft, promptMs, prompt tokens.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'harness', 'out'), RUN_START = Date.parse('2026-12-06T08:39:32Z');
for (const f of fs.readdirSync(OUT).filter((f) => /^b\d+\.json$/.test(f))) {
  const b = JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); if (b.header.startedAtMs < RUN_START) continue;
  b.records.forEach((r, i) => { if (r.ttft == null || r.ttft > 8333) console.log(b.header.label, b.header.kind, `pos ${i + 1}/${b.records.length}`, r.id, r.mode, 'ttft', r.ttft, 'promptMs', r.promptMs, 'promptTok', r.promptTokens, 'cached', r.cachedTokens); });
}
