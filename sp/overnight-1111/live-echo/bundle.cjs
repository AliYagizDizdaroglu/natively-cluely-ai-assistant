// Throwaway: bundle MAIN's ChipDeduper.ts (read only) into this folder so the replay can call the real code.
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
require(MAIN + '/node_modules/esbuild').buildSync({
  entryPoints: [MAIN + '/electron/services/ChipDeduper.ts'],
  bundle: true, platform: 'node', format: 'cjs', outfile: __dirname + '/ChipDeduper.bundle.cjs', logLevel: 'warning',
});
console.log('ok');
