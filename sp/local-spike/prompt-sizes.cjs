// Sizes of r4's captured answer prompts (counts only, never text): system/user chars, distinct systems,
// and the shared prefix between consecutive user prompts, to size a Haiku cost and prompt-caching plan.
// Tokens estimated at chars/4 (no tokenizer call). node prompt-sizes.cjs <prompts.json>
const j = require(require('path').resolve(process.argv[2]));
const a = Object.values(j);
const sys = a.map((p) => p.system ?? ''), usr = a.map((p) => p.user ?? '');
const pfx = (x, y) => { let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++; return i; };
const med = (v) => { const s = [...v].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const sum = (v) => v.reduce((p, q) => p + q, 0);
console.log('prompts', a.length, '| distinct system texts', new Set(sys).size, '| models', [...new Set(a.map((p) => p.model))].join(','));
console.log('system chars: median', med(sys.map((s) => s.length)), 'max', Math.max(...sys.map((s) => s.length)));
console.log('user chars: median', med(usr.map((s) => s.length)), 'max', Math.max(...usr.map((s) => s.length)));
const tot = sum(sys.map((s) => s.length)) + sum(usr.map((s) => s.length));
console.log('total input chars', tot, '~tokens', Math.round(tot / 4));
const up = usr.slice(1).map((u, i) => pfx(usr[i], u));
console.log('user prefix shared with previous prompt: median chars', med(up), 'min', Math.min(...up));
