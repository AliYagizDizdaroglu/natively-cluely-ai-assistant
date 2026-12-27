import fs from 'node:fs';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
let s = fs.readFileSync(`${SP}/live40/run.mjs`, 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 50)); s = s.replace(a, b); };
rep("const HERE = `${SP}/live40`;", "const HERE = `${SP}/live40`;\nconst OUT = `${SP}/et-relcheck`;");
rep("const MODEL = 'gemini-3.8-live';", "const MODEL = 'gemini-3.8-live-extended-thinking';\nconst LEVEL = arg('--level');\nif (!['low', 'medium'].includes(LEVEL)) { console.log('usage: --level low|medium --name N [--only C02]'); process.exit(2); }");
rep("const outDir = `${HERE}/runs`;", "const outDir = `${OUT}/runs`;");
rep("level: 'none'", "level: LEVEL");
const a = s.indexOf('const INSTRUCTION_SHA256'), b = s.indexOf('const SYSTEM = systemFor');
const newSys = `const LIVE_MODE = \`[LIVE MODE]
You are listening to a live job interview through the interviewer's microphone. The speaker is the INTERVIEWER; the candidate is described in the context below.
When the interviewer finishes a question, reply with exactly what the candidate should say next, following every rule above (spoken, first person, the answer's structure and length rules).
Output ONLY the answer itself: no greeting, no acknowledgement, no "let me think", no narration of your reasoning.
Wait until the interviewer has finished the whole question before answering. If what you heard is not a question for the candidate, output nothing.
[END LIVE MODE]\`;
const INSTRUCTION_SHA256 = 'et10-system';
function systemFor(main) {
    const p = P[main];
    if (!p?.system || !p?.user) throw new Error(\`\${main}: no captured s50k prompt\`);
    const a = p.user.indexOf('CONTEXT:'), b = p.user.indexOf('USER QUESTION:');
    if (a < 0 || b < a) throw new Error(\`\${main}: CONTEXT / USER QUESTION markers not found in the captured prompt\`);
    return \`\${p.system}\\n\\n\${p.user.slice(a, b).trim()}\\n\\n\${LIVE_MODE}\`;
}
`;
s = s.slice(0, a) + newSys + s.slice(b);
rep('systemInstruction: { parts: [{ text: SYSTEM }] },', 'systemInstruction: { parts: [{ text: SYSTEM }] },\n                    thinkingConfig: { thinkingLevel: LEVEL },');
fs.writeFileSync(`${SP}/et-relcheck/run.mjs`, s);
