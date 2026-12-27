// Inkling raw-prompt probe: Ollama's chat template path stops after 1 token; build the prompt by hand from the GGUF template's tokens.
// node raw-probe.mjs <effort 0.0..0.99> <text|none>
const eff = process.argv[2] ?? '0.0', pre = process.argv[3] ?? 'text';
const prompt = `<|message_system|><|content_text|>Thinking effort level: ${eff}<|end_message|><|message_user|><|content_text|>What is 17 + 25? Reply with the number only.<|end_message|><|message_model|>` + (pre === 'text' ? '<|content_text|>' : '');
const t0 = Date.now();
const j = await (await fetch('http://127.0.0.1:11434/api/generate', { method: 'POST', body: JSON.stringify({ model: 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL', raw: true, stream: false, keep_alive: '5m', prompt, options: { num_predict: 400, temperature: 0, stop: ['<|end_message|>'] } }) })).json();
const r = j.response || '';
console.log(JSON.stringify({ eff, pre, ms: Date.now() - t0, len: r.length, eval_count: j.eval_count, done_reason: j.done_reason, has42: /\b42\b/.test(r), head: r.slice(0, 80) }));
