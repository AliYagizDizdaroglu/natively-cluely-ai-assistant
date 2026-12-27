// Background sleeper: exits at the given local time so the session is re-invoked.   node wake-at.mjs "2026-11-04 03:05"
const t = new Date(process.argv[2].replace(' ', 'T')); const ms = t - Date.now();
console.log('waking at', t.toString(), 'in', Math.round(ms / 60000), 'min');
if (process.argv[3] !== '--check') setTimeout(() => console.log('WAKE', new Date().toString()), Math.max(0, ms));
