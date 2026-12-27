// Config kept outside the repo (nothing written into wt-integrate).
// The repo config excludes '.claude', which also matches the worktree's own path,
// so it would silently skip almost every test here.
import path from 'node:path';
const WT = path.resolve('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/wt-integrate');
export default {
  test: {
    environment: 'jsdom',
    include: ['electron/**/*.test.ts', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['**/node_modules/**', 'dist', 'dist-electron'],
    globals: true,
    setupFiles: [path.join(WT, 'electron', 'vitest.setup.ts')],
  },
};
