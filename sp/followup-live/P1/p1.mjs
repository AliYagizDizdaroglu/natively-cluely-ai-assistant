// P1: sha and provenance, no calls. Read-only on MAIN. Run: node p1.mjs > p1.out.txt
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const flip = (s) => { const b = Buffer.from(s); b[b.length >> 1] ^= 1; return b; };
const out = (k, v) => console.log(`${k}: ${v}`);
const eqBuf = (a, b) => Buffer.from(a).equals(Buffer.from(b));
// calibration: identical -> match, one byte flipped -> mismatch
const cal = (name, cmp, a) => {
  const same = cmp(a, Buffer.from(a)); const diff = cmp(a, flip(a));
  out(`CAL ${name}`, `identical->${same ? 'match' : 'MISMATCH(bad)'} ; one-byte-flip->${diff ? 'MATCH(BAD)' : 'mismatch(good)'}`);
  return same && !diff;
};
const rd = (p) => fs.readFileSync(p);
out('MAIN HEAD', execFileSync('git', ['-C', MAIN, 'rev-parse', 'HEAD']).toString().trim());
out('git status --short (4 touched files)', JSON.stringify(execFileSync('git', ['-C', MAIN, 'status', '--short', '--', 'electron/audio/routerInstruction.ts', 'electron/audio/LiveRouterSession.ts', 'electron/services/routeReader.ts', 'electron/services/routerArbiter.ts']).toString()));

// ---- check 1
const srcRI = rd(`${MAIN}/electron/audio/routerInstruction.ts`).toString('utf8');
const m = srcRI.match(/export const ROUTER_INSTRUCTION = ("(?:[^"\\]|\\.)*");/);
const srcInstr = JSON.parse(m[1]);
const fileInstr = rd(`${SP}/l20d/instruction.txt`);
out('1 l20d/instruction.txt sha256 (raw bytes)', sha(fileInstr));
out('1 l20d/instruction.txt sha256 (CRLF->LF, as r40-common loads)', sha(fileInstr.toString('utf8').replace(/\r\n/g, '\n')));
out('1 ROUTER_INSTRUCTION (parsed from .ts) sha256', sha(srcInstr));
out('1 raw file contains CR', fileInstr.includes(13));
cal('1', eqBuf, Buffer.from(srcInstr));
out('1 raw equal', eqBuf(fileInstr, srcInstr));
out('1 LF-normalised equal', eqBuf(fileInstr.toString('utf8').replace(/\r\n/g, '\n'), srcInstr));

// ---- built modules
const req = createRequire(import.meta.url);
let RI, LRS, RR, RA;
for (const [n, p] of [['routerInstruction', 'audio/routerInstruction.js'], ['LiveRouterSession', 'audio/LiveRouterSession.js'], ['routeReader', 'services/routeReader.js'], ['routerArbiter', 'services/routerArbiter.js']]) {
  try {
    const mod = req(`${MAIN}/dist-electron/electron/${p}`); out(`3 require ${n}`, `OK exports=${Object.keys(mod).length}`);
    if (n === 'routerInstruction') RI = mod; if (n === 'LiveRouterSession') LRS = mod; if (n === 'routeReader') RR = mod; if (n === 'routerArbiter') RA = mod;
  } catch (e) { out(`3 require ${n}`, `FAILED: ${e.message.split('\n')[0]}`); }
}
if (RI) {
  out('1b built ROUTER_INSTRUCTION sha256', sha(RI.ROUTER_INSTRUCTION));
  out('1b built == source constant', eqBuf(RI.ROUTER_INSTRUCTION, srcInstr));
  out('1b built == l20d file (LF-normalised)', eqBuf(RI.ROUTER_INSTRUCTION, fileInstr.toString('utf8').replace(/\r\n/g, '\n')));
}

// ---- check 2: harness system vs built buildRouterSystem
const { buildRSystem, loadCaptured } = await import(`file:///${SP}/router40/r40-common.mjs`);
const RS = buildRSystem('B'); const cap = loadCaptured();
out('2 harness (router40 buildRSystem B) system sha256 / chars', `${RS.systemSha} / ${RS.chars}`);
out('2 harness context sha256 / chars', `${sha(cap.context)} / ${cap.context.length}`);
if (LRS) {
  const built = LRS.buildRouterSystem(cap.context);
  out('2 built buildRouterSystem(ctx) sha256 / chars', `${sha(built)} / ${built.length}`);
  out('2 built ROUTER_SHAS_OK', LRS.ROUTER_SHAS_OK);
  cal('2', eqBuf, Buffer.from(built));
  out('2 byte-for-byte equal', eqBuf(built, RS.system));
  out('2 calibration: built(ctx with one byte flipped) vs harness system', !eqBuf(LRS.buildRouterSystem(flip(cap.context).toString('utf8')), RS.system) ? 'mismatch(good)' : 'MATCH(BAD)');
}

// ---- check 3: provenance
const pairs = [['routeReader', 'services/routeReader'], ['routerArbiter', 'services/routerArbiter'], ['LiveRouterSession', 'audio/LiveRouterSession'], ['routerInstruction', 'audio/routerInstruction']];
for (const [n, p] of pairs) {
  const ts = `${MAIN}/electron/${p}.ts`, js = `${MAIN}/dist-electron/electron/${p}.js`, map = `${js}.map`;
  const st = fs.statSync(ts), sj = fs.statSync(js);
  out(`3 ${n}.ts`, `sha256=${sha(rd(ts))} mtime=${st.mtime.toISOString()}`);
  out(`3 ${n}.js`, `sha256=${sha(rd(js))} mtime=${sj.mtime.toISOString()} dist_older_than_src=${sj.mtimeMs < st.mtimeMs}`);
  const mj = JSON.parse(rd(map).toString('utf8'));
  const sc = mj.sourcesContent?.[0];
  out(`3 ${n}.js.map`, `sources=${JSON.stringify(mj.sources)} sourcesContent_present=${sc != null} sourcesContent_sha256=${sc != null ? sha(sc) : 'n/a'} equals_current_ts=${sc != null ? eqBuf(sc, rd(ts)) : 'n/a'}`);
}
cal('3 (sourcesContent compare)', eqBuf, rd(`${MAIN}/electron/services/routeReader.ts`).toString('utf8'));
out('3 git last commit touching the 4 .ts', execFileSync('git', ['-C', MAIN, 'log', '-1', '--format=%h %cI', '--', 'electron/audio/routerInstruction.ts', 'electron/audio/LiveRouterSession.ts', 'electron/services/routeReader.ts', 'electron/services/routerArbiter.ts']).toString().trim());
out('3 build-marker strings in dist js', ['routeReader', 'routerArbiter'].map(n => `${n}:${(rd(`${MAIN}/dist-electron/electron/services/${n}.js`).toString().match(/BUILD_MARKER|built-from|build marker/gi) || []).length}`).join(' '));
if (RR && RA) out('3 exports', `routeReader=[${Object.keys(RR).join(',')}] routerArbiter=[${Object.keys(RA).join(',')}]`);

// ---- check 4: context vs smoke connect lines
const log = fs.readFileSync(`${MAIN}/verbal-diag.log`, 'utf8').split('\n').filter(l => l.includes('session connect model') && l.startsWith('[2026-10-26'));
log.forEach((l) => out('4 connect line', l));
const lastSmoke = log[log.length - 1] || '';
const mm = lastSmoke.match(/context_sha12=(\w+) context_chars=(\d+)/);
out('4 harness context sha12 / chars', `${sha(cap.context).slice(0, 12)} / ${cap.context.length}`);
if (mm) out('4 smoke context sha12 / chars', `${mm[1]} / ${mm[2]}  ->  ${mm[1] === sha(cap.context).slice(0, 12) && +mm[2] === cap.context.length ? 'SAME' : 'DEVIATION'}`);
out('4 smoke block/instr sha12', `${/block_sha12=(\w+)/.exec(lastSmoke)?.[1]} / ${/instruction_sha12=(\w+)/.exec(lastSmoke)?.[1]}  (harness ${RS.blockSha.slice(0, 12)} / ${sha(srcInstr).slice(0, 12)})`);
cal('4 (sha12 compare)', (a, b) => sha(a).slice(0, 12) === sha(b).slice(0, 12), cap.context);
