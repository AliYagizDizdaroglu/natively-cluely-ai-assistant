// For one run/id, say which filterVerbalLines rule matched (rule names only, no text).
import fs from 'fs'; import path from 'path';
const [runDir, id] = process.argv.slice(2);
const HARD_DROP = ['Time:', 'Space:', 'Why:', 'Time complexity', 'Space complexity', 'Are you looking for', 'Are you asking about', 'Are you more interested in', 'Would you like me', 'Would you prefer', 'Would you rather', 'Do you want me to', 'Do you want a', 'Do you want me', 'Should I focus on', 'Should I go', 'Should I start', 'Which would you', 'Which one would'];
const REW = [/^(I'll|I will|I am|I'm|Let me|Let's|I am going to|I'm going to)\s+(explain|show|demonstrate|describe|cover|outline|implement|illustrate|present|discuss|walk\s+(?:you\s+)?through|break\s+down|talk\s+about|go\s+through|go\s+over|run\s+through)\s+/i, /^(I'm|I am)\s+(explaining|showing|demonstrating|describing|covering|outlining|implementing|illustrating|presenting|discussing|walking\s+(?:you\s+)?through|breaking\s+down|going\s+through|using\s+a|using\s+the)\s+/i];
for (const f of fs.readdirSync(runDir)) {
  if (!/^interview60\.answers\..*\.json$/.test(f)) continue;
  const a = Object.values(JSON.parse(fs.readFileSync(path.join(runDir, f), 'utf8'))).find((x) => x && x.id === id);
  if (!a || !a.raw) continue;
  const hits = [];
  for (const l of a.raw.split('\n').map((s) => s.trimStart())) {
    if (/^(?:\d{1,2}[.)]|[-*•])\s+/.test(l)) hits.push('LIST_MARKER');
    const d = HARD_DROP.find((p) => l.startsWith(p)); if (d) hits.push(`HARD_DROP(${d})`);
    if (REW.some((r) => r.test(l))) hits.push('REWRITE_PREAMBLE');
  }
  console.log(f, id, hits.join(',') || '(none)');
}
