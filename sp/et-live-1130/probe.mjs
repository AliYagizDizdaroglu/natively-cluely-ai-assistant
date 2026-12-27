import fs from 'node:fs';
import { createRequire } from 'node:module';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const HERE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/et-live-1130';
const { GoogleGenAI } = createRequire(`${MAIN}/package.json`)('@google/genai');
const apiKey = fs.readFileSync(`${MAIN}/.env`, 'utf8').match(/^GEMINI_API_KEY=(.+)$/m)?.[1].trim().replace(/^["']|["']$/g, '');
const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (const [model, lvl] of [['gemini-3.8-live', null], ['gemini-3.8-live', 'minimal'], ['gemini-3.8-live', 'low'], ['gemini-3.8-live', 'medium'], ['gemini-3.8-live', 'high']]) {
    const st = { setup: false, closed: null, err: null };
    const config = { responseModalities: ['AUDIO'], systemInstruction: { parts: [{ text: 'Answer briefly.' }] }, inputAudioTranscription: {}, outputAudioTranscription: {} };
    if (lvl) config.thinkingConfig = { thinkingLevel: lvl };
    try {
        const s = await ai.live.connect({ model, config, callbacks: { onmessage: (m) => { if (m.setupComplete) st.setup = true; }, onerror: (e) => { st.err = String(e?.message ?? e).slice(0, 160); }, onclose: (e) => { st.closed = { code: e?.code, reason: String(e?.reason ?? '').slice(0, 160) }; } } });
        for (let w = 0; w < 8000 && !st.setup && !st.closed; w += 50) await sleep(50);
        try { s.close(); } catch { /* noop */ }
    } catch (e) { st.err = String(e?.message ?? e).slice(0, 160); }
    await sleep(1500);
    out.push({ model, level: lvl ?? '(none)', ...st });
    console.log(model, lvl ?? '(none)', st.setup ? 'ACCEPT' : 'REJECT', JSON.stringify(st.closed), st.err ?? '');
}
fs.writeFileSync(`${HERE}/probe.out.json`, JSON.stringify(out, null, 1));
