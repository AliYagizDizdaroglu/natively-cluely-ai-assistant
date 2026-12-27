// Throwaway: apply the B2 edit to LLMHelper.ts with exact-match checks.
const fs = require('fs');
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
const rep = (a, b) => { if (s.split(a).length !== 2) throw new Error('not unique/found: ' + a.slice(0, 50)); s = s.replace(a, () => b); };
rep('qwenStallMs, qwenStartMs, qwenTried', 'qwenStallMs, qwenStartMs, QWEN_START_MS, qwenTried');
rep('counted: false, cut: false, settled: null as First', 'counted: false, cut: false, cutAt: 0, settled: null as First');
rep('      if (leg.settled === null) leg.cut = true;   // stopped by us with no result yet: the stall mark still counts it (see `markTimer`)',
  '      // Stopped by us with no result yet: the stall mark still counts it, but only if it was cut at QWEN_START_MS or later (see `markTimer`).\n      if (leg.settled === null) { leg.cut = true; leg.cutAt = since(); }');
rep('(l.settled === null || l.cut)) { l.counted = true; qwenBreakerFailure', '(l.cut ? l.cutAt >= QWEN_START_MS : l.settled === null)) { l.counted = true; qwenBreakerFailure');
rep('by us (Qwen won before the mark). A leg that errored', 'by us at QWEN_START_MS or later (B2: a Qwen win earlier says nothing about 3.1-lite, so NATIVELY_QWEN_START_MS=2500 cannot open the breaker). A leg that errored');
fs.writeFileSync(f, s);
