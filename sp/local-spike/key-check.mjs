// Status-only check of the Anthropic key in MAIN's .env (run with node --env-file=<MAIN>/.env). Prints names, shape and HTTP status, never the value.
const VAR = process.argv[2] || 'CLAUDE_API_KEY';
const k = process.env[VAR] ?? '';
console.log('checking variable', VAR);
const names = Object.keys(process.env).filter((n) => /ANTHROPIC|CLAUDE/i.test(n));
console.log('anthropic/claude env names present:', names.join(', ') || 'none');
console.log('ANTHROPIC_API_KEY set:', k.length > 0, '| looks like sk-ant-api key:', k.startsWith('sk-ant-api'), '| length', k.length);
if (!k) process.exit(1);
const t0 = Date.now();
const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': k, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 16, messages: [{ role: 'user', content: 'Reply with the word OK.' }] }) });
const j = await r.json().catch(() => ({}));
console.log('HTTP', r.status, '| model', j.model ?? '-', '| stop', j.stop_reason ?? '-', '| usage in/out', j.usage?.input_tokens, '/', j.usage?.output_tokens, '| error type', j.error?.type ?? 'none', '|', Date.now() - t0, 'ms');
