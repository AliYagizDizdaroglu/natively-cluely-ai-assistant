// haiku-rows-b1.mjs: the three guard rows for the Haiku shadow (flight r6, BRIEF-task2): hs1 the flag, hs2 the dist carries the shadow, hs3 the key reaches the API.
// Pure functions that return a refusal text (or null / a status): guard-b1.mjs wraps them in its fail(); guard-b1-cal.mjs calls them directly and through the guard.
// The key is read in-process from .env and goes into ONE request header; no function here returns, prints or throws it.
import fs from 'node:fs';
import path from 'node:path';

export const KEY_NAME = 'CLAUDE_API_KEY';
export const SHADOW_MODEL = 'claude-haiku-5-5';
const DOTENV_NAME = /^\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?)/;      // the same name rule as guard-b1's check 10a

/** hs1: NATIVELY_HAIKU_SHADOW is exactly "1" (the app also accepts " 1 " by trimming; the flight does not). */
export function shadowFlagProblem(env) {
    const v = env.NATIVELY_HAIKU_SHADOW;
    return v === '1' ? null : `NATIVELY_HAIKU_SHADOW is ${v === undefined ? 'unset' : JSON.stringify(v)}, not exactly "1" - the flight measures the Haiku shadow`;
}

/** hs2: dist-electron/electron/llm/haikuShadow.js exists and names the model, and LLMHelper.js requires it. distRoot is the dist-electron folder. */
export function shadowDistProblem(distRoot) {
    const shadow = path.join(distRoot, 'electron', 'llm', 'haikuShadow.js');
    let text;
    try { text = fs.readFileSync(shadow, 'utf8'); } catch (e) { return `the built ${shadow} cannot be read: ${e.code ?? e.message} - rebuild the dist from the shadow commit`; }
    if (!text.includes(SHADOW_MODEL)) return `the built haikuShadow.js does not name ${SHADOW_MODEL}`;
    const helper = path.join(distRoot, 'electron', 'LLMHelper.js');
    let h;
    try { h = fs.readFileSync(helper, 'utf8'); } catch (e) { return `the built ${helper} cannot be read: ${e.code ?? e.message}`; }
    if (!/haikuShadow/.test(h)) return 'the built LLMHelper.js does not reference haikuShadow - the shadow is not wired into this build';
    return null;
}

/** hs3: ONE request with the key from envFile; returns the HTTP status. Throws an Error (no key in its text) when the key cannot be found or the call cannot be made. */
export async function haikuKeyStatus(envFile, fetchImpl) {
    let text;
    try { text = fs.readFileSync(envFile, 'utf8'); } catch (e) { throw new Error(`cannot read ${envFile}: ${e.code ?? e.name}`); }
    const lines = text.split(/\r?\n/);
    const names = lines.map((l) => l.match(DOTENV_NAME)?.[1]).filter(Boolean);
    const exact = names.filter((n) => n === KEY_NAME).length;
    const lookalike = names.filter((n) => n !== KEY_NAME && n.toLowerCase() === KEY_NAME.toLowerCase());
    if (exact === 0) throw new Error(`${envFile} has no ${KEY_NAME}= line`);
    if (exact > 1) throw new Error(`${envFile} declares ${KEY_NAME} ${exact} times`);
    if (lookalike.length) throw new Error(`${envFile} also declares ${lookalike.join(', ')}: Windows environment names are case-insensitive, so the app could read the wrong one`);
    const line = lines.find((l) => l.match(DOTENV_NAME)?.[1] === KEY_NAME);
    let key = line.slice(line.indexOf('=') + 1).trim();
    if (/^(["']).*\1$/.test(key)) key = key.slice(1, -1);
    else key = key.replace(/\s+#.*$/, '').trim();         // M3: dotenv drops an unquoted inline comment
    if (!key) throw new Error(`${KEY_NAME} is empty in ${envFile}`);
    let res;
    try {
        res = await fetchImpl('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
            body: JSON.stringify({ model: SHADOW_MODEL, max_tokens: 16, messages: [{ role: 'user', content: 'Hello' }] }),
            signal: AbortSignal.timeout(30000),
        });
    } catch (e) { throw new Error(`the request did not complete: ${e?.name ?? 'error'}${e?.cause?.code ? ' ' + e.cause.code : ''}`); }
    await res.text().catch(() => '');           // drained, never read
    return res.status;
}
