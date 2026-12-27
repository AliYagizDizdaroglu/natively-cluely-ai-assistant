// Live exercise (throwaway): the BUILT shadow module (esbuild of electron/llm/haikuShadow.ts at c8cf7c1b) against the real API,
// two r4 captured prompts sharing a system block, with the app's key from MAIN .env (node --env-file). Writes haiku-shadow.jsonl in
// this folder; prints only the shadow's own console lines and record field shapes (never text, never the key).
//   node --env-file=<MAIN>/.env live-probe.cjs <bundle.cjs> <prompts.json>
const fs = require('fs');
process.type = 'browser';   // the module writes its record only from the Electron main process
process.chdir(__dirname);
const { runHaikuShadow } = require(process.argv[2]);
const prompts = Object.values(JSON.parse(fs.readFileSync(process.argv[3], 'utf8')));
const pair = prompts.filter((p) => p.system === prompts[0].system).slice(0, 2);
(async () => {
    try { fs.unlinkSync('haiku-shadow.jsonl'); } catch {}
    for (const p of pair) await runHaikuShadow({ apiKey: process.env.CLAUDE_API_KEY ?? null, systemInstruction: p.system, userMessage: p.user, t0: Date.now(), hedgeFront: 'gemini-3.5-flash-lite' });
    await new Promise((r) => setTimeout(r, 500));
    for (const l of fs.readFileSync('haiku-shadow.jsonl', 'utf8').trim().split('\n')) {
        const r = JSON.parse(l);
        console.log(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'text' ? `${String(v).length} chars` : v])));
    }
})();
