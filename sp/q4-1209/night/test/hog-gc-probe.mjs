// live-safe probe for test/fix1.test.mjs. Run with `node --expose-gc`; without the flag realMemory() must refuse (exit non-zero, stderr names --expose-gc).
//   (no argument)  4 x 16 MB random blocks through the hog's real memory helper; prints arrayBuffers MB before and after free + gc.
//   runhog         4 x 32 MB through runHog itself: 4 grow ticks, one free-ALL tick (Available 500), two idle ticks (Available 3,000 = hold); prints the
//                  status heldMB after each tick - it must read 0 after the idle ticks (gc at the START of every tick, review round 2 A).
import { realMemory, runHog } from '../hog.mjs';
import { S1P } from '../config.mjs';

const mem = realMemory();
if (process.argv[2] === 'runhog') {
  const seq = [5000, 5000, 5000, 5000, 500, 3000, 3000]; let tick = 0; const held = [];
  await runHog({ cfg: { ...S1P, blockMB: 32, loopMs: 50 }, readAvail: () => seq[tick], readCommitPct: () => 10, ...mem, now: Date.now, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), parentAlive: () => true,
    writeStatus: (s) => held.push(s.heldMB), onTick: () => { tick++; }, maxTicks: seq.length });
  console.log(JSON.stringify({ held }));
} else {
  const blocks = [];
  for (let i = 0; i < 4; i++) blocks.push(mem.alloc(16));
  const before = mem.heldMB();
  while (blocks.length) mem.free(blocks.pop());
  mem.gc();
  await new Promise((r) => setTimeout(r, 100));
  mem.gc();
  console.log(JSON.stringify({ before: Math.round(before), after: Math.round(mem.heldMB()) }));
}
