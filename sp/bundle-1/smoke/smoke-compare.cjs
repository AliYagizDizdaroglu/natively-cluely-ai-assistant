// Per run log: drill armed, Ollama already running at app start, Live question lines, ear 'client inactivity' closes.
const fs = require('fs');
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const runs = [['10-28 smoke', `${G}/electron/test/golden/interview60.runs/2026-10-28T06-03-05-b1-smoke/natively_debug.log`],
    ['10-29 smoke', `${G}/electron/test/golden/interview60.runs/2026-10-29T04-22-06-b1-smoke/natively_debug.log`],
    ['11-02 r4 flight', `${G}/electron/test/golden/interview60.runs/2026-11-02T17-46-22-b1-final/natively_debug.log`],
    ['11-03 19:30 smoke', `${G}/natively_debug.log.1`], ['11-04 08:40 smoke', `${G}/natively_debug.log`]];
const n = (s, re) => (s.match(re) || []).length;
for (const [name, f] of runs) {
    const s = fs.readFileSync(f, 'utf8');
    console.log(name.padEnd(18), 'drill', n(s, /\[Drill\] armed/g), 'ollamaRunning', n(s, /Ollama is already running/g), 'ollamaNotDetected', n(s, /Ollama not detected/g),
        'liveQ', n(s, /\[Main\] Live question/g), 'inactivity', n(s, /client inactivity/g), 'aborted', n(s, /LiveRouter\] close[^\n]*aborted/g));
}
