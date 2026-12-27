// Print Inkling's Ollama template, parameters, architecture and context length (no prompt sent).
const r = await fetch('http://127.0.0.1:11434/api/show', { method: 'POST', body: JSON.stringify({ model: 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL' }) });
const j = await r.json();
console.log(j.template);
console.log('PARAMS', j.parameters);
console.log('ARCH', j.model_info?.['general.architecture'], Object.entries(j.model_info || {}).filter(([k]) => /context_length|expert/.test(k)));
