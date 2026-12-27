// Mid-flight counter for the n6 flight: counts only (no question or answer text). Usage: node live-watch.mjs [runDir]
import fs from 'node:fs';
const RUNS = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-n5/electron/test/golden/interview60.runs';
const dir = process.argv[2] ?? `${RUNS}/${fs.readdirSync(RUNS).filter((n) => n.endsWith('-q4d-flight')).sort().pop()}`;
const lines = fs.readFileSync(`${dir}/natively_debug.log`, 'utf8').split('\n');
const c = {}; const inc = (k) => (c[k] = (c[k] || 0) + 1);
const src = {}; let first = null, last = null;
for (const l of lines) {
  const m = l.match(/^(\S+Z) \[\w+\] (.*)$/); if (!m) continue; const b = m[2]; const ts = Date.parse(m[1]);
  first ??= ts; last = ts; let x;
  if (/^\[Main\] Live question \(/.test(b)) inc('liveQuestion');
  if ((x = b.match(/^\[Router\] turn=\d+ route=(\S+)/))) inc('route:' + x[1]);
  if ((x = b.match(/^\[Main\] answer source: (\S+)/))) src[x[1] + (/\(hedge\)/.test(b) ? ' hedge' : /\(fallback\)/.test(b) ? ' fallback' : '')] = (src[x[1] + (/\(hedge\)/.test(b) ? ' hedge' : /\(fallback\)/.test(b) ? ' fallback' : '')] || 0) + 1;
  if ((x = b.match(/verbal hedge: won by (\S+)/))) inc('hedgeWon:' + x[1]);
  if (/verbal hedge: no answer/.test(b)) inc('hedgeNoAnswer');
  if (/ended with no answer text/.test(b)) inc('NEW emptyEndRedirect');
  if (/failed before first token .*redirecting/.test(b)) inc('preTokenRedirect');
  if (/verbal re-ask:/.test(b)) inc('midAnswerReask');
  if (/offers block before the spoken answer/.test(b)) inc('offersFirst');
  if ((x = b.match(/^\[Main\] answer failed turn=\d+ kind=(\S+)/))) inc('answerFailed:' + x[1]);
  if (/addAssistantMessage called with: Could you repeat/.test(b)) inc('cannedReask');
  if (/qwen leg: start/.test(b)) inc('qwenStart');
  if (/qwen breaker: .*failure/.test(b)) inc('qwenBreakerFail');
  if (/\b503\b|UNAVAILABLE|overloaded/i.test(b)) inc('gemini503ish');
  if (/\[LiveRouter\] goAway /.test(b)) inc('goAway');
  if (/\[LiveRouter\] drain report /.test(b)) inc('drainReport');
  if (/\[LiveRouter\] watchdog: .*counted=yes/.test(b)) inc('watchdogCounted');
  if (/\[LiveRouter\] watchdog: (reconnect|fire)/.test(b)) inc('watchdogFired');
  if (/guard: trip/.test(b)) inc('guardTrip');
  if ((x = b.match(/\[Answer\] budget: words=(\d+)/))) { inc('answers'); c.wordsMax = Math.max(c.wordsMax || 0, +x[1]); }
  if (/\[ERROR\]|Uncaught|unhandled/i.test(l)) inc('errorLines');
}
console.log(dir.split('/').pop(), `span ${((last - first) / 60000).toFixed(1)} min`);
console.log(JSON.stringify(c));
console.log('answer source:', JSON.stringify(src));
