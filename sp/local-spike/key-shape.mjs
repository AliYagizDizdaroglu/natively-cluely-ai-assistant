// For each Claude-key line in an env file: name, value length, whether it looks like an Anthropic API key; then one tiny Haiku call per key.
// Prints shapes and HTTP status only, never a value. node key-shape.mjs <env file>
import fs from 'fs';
const lines = fs.readFileSync(process.argv[2], 'utf8').split(/\r?\n/);
for (const l of lines) {
    const m = l.match(/^\s*(claude_api_key|CLAUDE_API_KEY|ANTHROPIC_API_KEY)\s*=\s*(.*)$/i); if (!m) continue;
    const v = m[2].trim().replace(/^['"]|['"]$/g, '');
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': v, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 16, messages: [{ role: 'user', content: 'Reply with the word OK.' }] }) });
    const j = await r.json().catch(() => ({}));
    const kind = ['sk-ant-api', 'sk-ant-oat', 'sk-ant-admin', 'sk-ant-'].find((p) => v.startsWith(p)) ?? 'no sk-ant- prefix';
    console.log(`${m[1]}: length ${v.length}, prefix class ${kind}, has whitespace ${/\s/.test(v)} -> HTTP ${r.status} ${j.error?.type ?? ''} ${(j.error?.message ?? '').slice(0, 160)}${j.model ? ' model ' + j.model : ''}${j.usage ? ' tokens ' + j.usage.input_tokens + '/' + j.usage.output_tokens : ''}`);
}
