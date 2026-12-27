// af (S5 plan rev 2a, sections 2 and 4): build the two Live system texts, B0 and L1, from MAIN's routerInstruction.ts and the stand-in context. Derived from et-relcheck\appprompt\mkapp.mjs
// (the original and its app-system.txt are never touched or used: its VOID.txt marks that file a rematch artefact). Prints shas, counts and line numbers only, never text.
// REFUSES unless: the replaced sentence occurs exactly once in ROUTER_INSTRUCTION; BLOCK_B sha12 is e11c240063ea; B0 instruction sha12 is e29bf3810128; B0 and L1 differ in exactly ONE line and that line is
// exactly the one registered sentence swap; the context bytes are identical in both.
import fs from 'node:fs'; import { createHash } from 'node:crypto';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const OUT = `${SP}/overnight-1020/af/live`;
const src = fs.readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/audio/routerInstruction.ts', 'utf8');
const g = (n) => { const i = src.indexOf(`export const ${n} = "`); if (i < 0) throw new Error(`no ${n}`); const s = i + `export const ${n} = `.length; let j = s + 1; while (src[j] !== '"') j += src[j] === '\\' ? 2 : 1; return JSON.parse(src.slice(s, j + 1)); };
const h = (s) => createHash('sha256').update(s).digest('hex'), h12 = (s) => h(s).slice(0, 12);
const refuse = (m) => { console.log('REFUSED: ' + m); process.exit(2); };
const I = g('ROUTER_INSTRUCTION'), B = g('ROUTER_BLOCK_B');
if (h12(I) !== 'e29bf3810128') refuse(`B0 instruction sha12 ${h12(I)} is not e29bf3810128`);
if (h12(B) !== 'e11c240063ea') refuse(`BLOCK_B sha12 ${h12(B)} is not e11c240063ea`);
const FROM = 'Open with substance, not with a restatement of the question.';
// the registered wording: SPEC-answer-first.md rev 2a section 1.2, verbatim (the plan's rev 2a section 2 points at it)
const TO = 'Your first sentence is the answer itself; never restate or paraphrase the question first, and never open with "To <do what was asked>, you can". This decides only how the answer opens, not its length.';
const cnt = (s, x) => s.split(x).length - 1;
if (cnt(I, FROM) !== 1) refuse(`the replaced sentence occurs ${cnt(I, FROM)} times in ROUTER_INSTRUCTION, need exactly 1`);
const spec = fs.readFileSync(`${SP}/answer-first/SPEC-answer-first.md`, 'utf8');
if (cnt(spec, TO) !== 1) refuse(`the registered L1 sentence does not occur exactly once in the spec (${cnt(spec, TO)})`);
const I1 = I.replace(FROM, () => TO);
const l20 = `${SP}/l20d/instruction.txt`;
const l20sha = fs.existsSync(l20) ? h12(fs.readFileSync(l20, 'utf8').replace(/\r\n/g, '\n')) : 'absent';
const ctx = fs.readFileSync(`${SP}/bundle-1/routing/substitute-context.txt`, 'utf8');
const sys0 = `${I}\n\n${ctx}\n\n${B}`, sys1 = `${I1}\n\n${ctx}\n\n${B}`;
// gate: line-level diff, counts only
const l0 = sys0.split('\n'), l1 = sys1.split('\n');
if (l0.length !== l1.length) refuse(`line counts differ ${l0.length} vs ${l1.length}`);
const ch = l0.map((l, i) => (l === l1[i] ? -1 : i)).filter((i) => i >= 0);
if (ch.length !== 1) refuse(`${ch.length} lines differ, need exactly 1`);
if (l1[ch[0]].split(TO).join(FROM) !== l0[ch[0]]) refuse('the one changed line is not exactly the registered swap');
if (cnt(sys1, TO) !== 1 || cnt(sys1, FROM) !== 0 || cnt(sys0, FROM) !== 1 || cnt(sys0, TO) !== 0) refuse('the sentence counts after the swap are wrong');
if (sys1.slice(sys1.indexOf('\n\n') + 2).endsWith(B) === false || !sys1.endsWith(B) || !sys0.endsWith(B)) refuse('BLOCK_B is not the unchanged tail');
if (!sys0.includes(ctx) || !sys1.includes(ctx)) refuse('the context is not in both texts');
fs.writeFileSync(`${OUT}/app-system.B0.txt`, sys0); fs.writeFileSync(`${OUT}/app-system.L1.txt`, sys1);
const rec = { B0: { sha256: h(sys0), chars: sys0.length, lines: l0.length, instrSha12: h12(I) }, L1: { sha256: h(sys1), chars: sys1.length, lines: l1.length, instrSha12: h12(I1) },
    changedLine: ch[0] + 1, charDelta: sys1.length - sys0.length, blockB: h12(B), ctxSha12: h12(ctx), ctxChars: ctx.length, l20dInstructionTxtSha12: l20sha, regeneratedFileExists: false };
fs.writeFileSync(`${OUT}/mkapp-af.record.json`, JSON.stringify(rec, null, 1));
console.log('B0 system sha256', rec.B0.sha256, 'chars', rec.B0.chars, 'lines', rec.B0.lines, 'instr12', rec.B0.instrSha12);
console.log('L1 system sha256', rec.L1.sha256, 'chars', rec.L1.chars, 'lines', rec.L1.lines, 'instr12', rec.L1.instrSha12);
console.log('gate: exactly 1 line differs (line', rec.changedLine, '), char delta', rec.charDelta, '; BLOCK_B', rec.blockB, '; ctx', rec.ctxSha12, rec.ctxChars, 'chars; l20d/instruction.txt sha12(LF)', l20sha);
