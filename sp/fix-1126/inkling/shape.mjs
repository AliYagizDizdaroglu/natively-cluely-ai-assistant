// Shape check on ONE synthetic question (no captured content): phase 1 = thinking only (stop at <|end_message|>), phase 2 = answer after we
// close the thinking block. Prints done reasons, token counts and the first 200 chars of each phase.
const MODEL = process.argv[2] || 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL', URL = 'http://127.0.0.1:11434';
const INK = { temperature: 1.0, top_p: 1.0, top_k: 0, min_p: 0.0, num_ctx: 8192, num_batch: 512 };
const p = '<|message_system|><|content_text|>You are an interview assistant. Answer briefly in the first person as the candidate.<|end_message|>'
  + '<|message_system|><|content_text|>Thinking effort level: 0<|end_message|><|message_user|><|content_text|>What is the time complexity of binary search and why?<|end_message|>';
const gen = async (prompt, extra) => (await (await fetch(URL + '/api/generate', { method: 'POST', body: JSON.stringify({ model: MODEL, raw: true, stream: false, keep_alive: -1, prompt, options: { ...INK, ...extra } }) })).json());
const a = await gen(p + '<|message_model|><|content_thinking|>', { num_predict: 400, stop: ['<|end_message|>'] });
console.log('PHASE1 done', a.done_reason, 'eval', a.eval_count, 'ms', Math.round(a.total_duration / 1e6), '\n', JSON.stringify(a.response.slice(0, 200)));
const b = await gen(p + '<|message_model|><|content_thinking|>' + a.response + '<|end_message|><|message_model|><|content_text|>', { num_predict: 300, stop: ['<|end_message|>', '<|content_model_end_sampling|>'] });
console.log('PHASE2 done', b.done_reason, 'eval', b.eval_count, 'ms', Math.round(b.total_duration / 1e6), 'promptEval', b.prompt_eval_count, '\n', JSON.stringify(b.response.slice(0, 200)));
const c = await gen(p, { num_predict: 60 });   // template end, no header: what does the model emit first (text only)?
console.log('NOHEADER done', c.done_reason, 'eval', c.eval_count, '\n', JSON.stringify(c.response.slice(0, 200)));
