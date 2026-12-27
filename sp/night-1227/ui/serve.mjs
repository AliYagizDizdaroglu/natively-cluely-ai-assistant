// Throwaway server for the UI screenshots. Nothing is written into the repo or its node_modules.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WT = process.env.WT || 'C:/Users/sotka/natively-wt/v1-keep';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const req = createRequire(WT + '/package.json');

export async function start() {
  const { createServer } = req('vite');
  const react = req('@vitejs/plugin-react');
  const tw = req('tailwindcss/loadConfig')(WT + '/tailwind.config.js');
  const nm = WT + '/node_modules/';
  let cases = {};
  const server = await createServer({
    configFile: false, root: HERE, cacheDir: path.join(HERE, '.vite-cache'), logLevel: 'error',
    define: { 'process.platform': JSON.stringify('win32') },
    plugins: [(react.default || react)(), {
      name: 'timings',
      configureServer(s) {
        s.middlewares.use('/timings.json', (r, res) => {
          const c = new URL(r.url, 'http://x').searchParams.get('case');
          res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(cases[c] ?? null));
        });
      },
    }],
    resolve: {
      alias: [
        { find: '@wt', replacement: WT + '/src' },
        { find: '@', replacement: WT + '/src' },
        { find: /^react$/, replacement: nm + 'react' },
        { find: /^react-dom$/, replacement: nm + 'react-dom' },
        { find: /^react\/(.*)$/, replacement: nm + 'react/$1' },
        { find: /^react-dom\/(.*)$/, replacement: nm + 'react-dom/$1' },
        { find: /^react-query$/, replacement: nm + 'react-query' },
      ],
    },
    css: { postcss: { plugins: [req('tailwindcss')({ ...tw, content: [WT + '/src/**/*.{js,jsx,ts,tsx}', WT + '/premium/src/**/*.{js,jsx,ts,tsx}'] }), req('autoprefixer')] } },
    server: { port: 5317, strictPort: true, host: '127.0.0.1', fs: { strict: false } },
  });
  await server.listen();
  return { server, cases, url: 'http://127.0.0.1:5317/' };
}
