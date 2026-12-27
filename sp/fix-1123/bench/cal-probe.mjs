// Calibration probe: makes N fetch calls to a dead URL through whatever fetch the preloads installed (ledger over nonet). Prints how many threw.
const n = Number(process.env.PROBE_CALLS || 5);
let thrown = 0;
for (let i = 0; i < n; i++) { try { await fetch('https://invalid.example/probe', { method: 'POST' }); } catch { thrown++; } }
console.log(`probe: ${thrown} throws of ${n} calls`);
