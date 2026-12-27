// 2026-12-18: print the names of models that support bidiGenerateContent (Live). Key read in-process; never printed.
import fs from 'node:fs';
import { MAIN } from './lib/paths.mjs';
const env = fs.readFileSync(`${MAIN}/.env`, 'utf8');
const key = env.match(/^GEMINI_API_KEY=(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
if (!key) { console.log('GEMINI_API_KEY absent'); process.exit(2); }
let url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000';
const r = await fetch(url, { headers: { 'x-goog-api-key': key } });
if (!r.ok) { console.log('HTTP', r.status); process.exit(1); }
const j = await r.json();
console.log("next page:", !!j.nextPageToken, "total", (j.models??[]).length); for (const m of (j.models ?? []).filter((m) => /live|duplex/i.test(m.name))) console.log("live-named:", m.name, (m.supportedGenerationMethods??[]).join(",")); for (const m of j.models ?? []) if ((m.supportedGenerationMethods ?? []).includes('bidiGenerateContent')) console.log(m.name);
