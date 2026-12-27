// Effective-usage breakdown of one session: main transcript by tool group, subagents by description. Counts only.
const fs = require('fs'), path = require('path');
const P = path.join(process.env.USERPROFILE, '.claude/projects/C--Users-sotka-OneDrive-Masa-st--natively-cluely-ai-assistant--claude-worktrees-nifty-lederberg-49681a');
const ID = '9c5886c7-cdbd-48af-b8bc-e9275012ec64';
const eff = (u) => (u.input_tokens || 0) + 0.1 * (u.cache_read_input_tokens || 0) + 2 * (u.cache_creation_input_tokens || 0) + 5 * (u.output_tokens || 0);
const since = process.argv[2] || '';   // ISO date prefix filter, e.g. 2026-12-15
async function scan(file, onMsg) {
  const seen = new Set();
  const rl = require('readline').createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"usage"')) continue;
    if (!line) continue; let j; try { j = JSON.parse(line); } catch { continue; }
    if (j.type !== 'assistant' || !j.message?.usage) continue;
    if (since && !(j.timestamp || '').startsWith(since)) continue;
    const k = j.message.id || j.uuid; if (seen.has(k)) continue; seen.add(k);
    onMsg(j);
  }
}
const group = (name) => {
  if (!name) return 'thinking + replies';
  if (name.startsWith('mcp__Claude_Browser')) return 'built-in browser';
  if (name.startsWith('mcp__ccd_') || name.startsWith('mcp__scheduled') || name === 'CronCreate' || name === 'CronDelete' || name === 'CronList') return 'app/session tools';
  if (name.startsWith('mcp__')) return 'other connectors';
  if (['WebSearch', 'WebFetch'].includes(name)) return 'web research';
  if (['Read', 'Write', 'Edit', 'Glob', 'Grep'].includes(name)) return 'file operations';
  if (['Bash', 'PowerShell', 'Monitor', 'TaskStop'].includes(name)) return 'shell commands';
  if (['Agent', 'SendMessage'].includes(name)) return 'dispatching subagents';
  return 'other tools';
};
const main = {}; let mainTotal = 0, first = null, last = null;
(async () => { await scan(path.join(P, ID + '.jsonl'), (j) => {
  const tools = (j.message.content || []).filter((c) => c.type === 'tool_use').map((c) => c.name);
  const g = group(tools[0]); const e = eff(j.message.usage); main[g] = (main[g] || 0) + e; mainTotal += e;
  first ??= j.timestamp; last = j.timestamp;
});
const subDir = path.join(P, ID, 'subagents'); const subs = [];
for (const f of fs.readdirSync(subDir).filter((x) => x.endsWith('.jsonl'))) {
  let e = 0, model = '', n = 0; await scan(path.join(subDir, f), (j) => { e += eff(j.message.usage); model = j.message.model || model; n++; });
  if (!n) continue;
  let desc = ''; const meta = path.join(subDir, f.replace('.jsonl', '.meta.json')); if (fs.existsSync(meta)) { try { desc = JSON.parse(fs.readFileSync(meta, 'utf8')).description || ''; } catch {} }
  subs.push({ f, e, model, desc });
}
const M = (x) => (x / 1e6).toFixed(1) + 'M';
console.log('window', first, '..', last);
console.log('MAIN total', M(mainTotal)); for (const [k, v] of Object.entries(main).sort((a, b) => b[1] - a[1])) console.log('  ', k, M(v));
const subTotal = subs.reduce((a, s) => a + s.e, 0);
console.log('SUBAGENTS', subs.length, 'total', M(subTotal));
const byModel = {}; for (const s of subs) { const m = /opus/.test(s.model) ? 'opus' : /sonnet/.test(s.model) ? 'sonnet' : /haiku/.test(s.model) ? 'haiku' : s.model || '?'; byModel[m] = (byModel[m] || 0) + s.e; }
console.log('  by model', JSON.stringify(Object.fromEntries(Object.entries(byModel).map(([k, v]) => [k, M(v)]))));
for (const s of subs.sort((a, b) => b.e - a.e).slice(0, 15)) console.log('  ', M(s.e), s.model.replace('claude-', ''), s.desc.slice(0, 50));

})();
