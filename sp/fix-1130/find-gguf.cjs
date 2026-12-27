// Map Ollama model names -> the GGUF blob path on disk (manifest layer mediaType ...model). Names, paths and sizes only.
const fs = require('fs'), path = require('path'), os = require('os');
const ROOT = process.env.OLLAMA_MODELS || path.join(os.homedir(), '.ollama', 'models');
const man = path.join(ROOT, 'manifests');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walk(man)) {
  const rel = path.relative(man, f).split(path.sep).join('/');
  if (!/qwen3\.8|inkling/i.test(rel)) continue;
  const m = JSON.parse(fs.readFileSync(f, 'utf8'));
  const layer = (m.layers || []).find((l) => /image\.model$/.test(l.mediaType));
  if (!layer) continue;
  const blob = path.join(ROOT, 'blobs', layer.digest.replace(':', '-'));
  console.log(rel, '\n   ', blob, (fs.statSync(blob).size / 2 ** 30).toFixed(2) + ' GB');
}
