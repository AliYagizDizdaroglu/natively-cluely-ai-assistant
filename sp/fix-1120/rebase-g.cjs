// In the G worktree: rebase fix/b1-1120-frag (fad834c8..1bdf3e95) onto E's head aeb3b3bf. Refuses unless the worktree is clean and on that branch.
const { spawnSync } = require('child_process');
const WT = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/agent-a8567cdd42e245818';
const g = (a) => { const r = spawnSync('git', a, { cwd: WT, encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout + r.stderr).trim() }; };
const br = g(['rev-parse', '--abbrev-ref', 'HEAD']).out, st = g(['status', '--porcelain', '--untracked-files=no']).out, head = g(['rev-parse', 'HEAD']).out;
console.log('branch', br, 'head', head, 'dirty', st ? st.split('\n').length : 0);
if (br !== 'fix/b1-1120-frag' || !head.startsWith('1bdf3e95') || st) { console.log('REFUSED'); process.exit(2); }
const r = g(['rebase', '--onto', 'aeb3b3bf54abad1f51a62333b52da3acdba0c463', 'fad834c83c2b847599faf092a0260eabe36501b7', 'fix/b1-1120-frag']);
console.log(r.ok ? 'rebased' : 'REBASE FAILED', r.out.split('\n').slice(-3).join(' | '));
if (!r.ok) { console.log(g(['rebase', '--abort']).out); process.exit(1); }
console.log(g(['log', '--oneline', 'b164843a..HEAD']).out);
