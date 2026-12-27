/**
 * Shared helpers for the interview60 harness. Pure where possible so they can
 * be unit-tested; the run script, the metrics module and the report import them.
 */
import fs from 'node:fs';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const nowIso = () => new Date().toISOString();

/**
 * A named key from the environment first — a launcher can run `node --env-file=<path>` for a
 * checkout that has none of its own, which is how a worktree runs a harness against another
 * checkout's key — else the project's own .env file, else undefined. Never throws on a missing
 * .env (a worktree has none) and never logs the value; the caller decides what a missing key
 * means for it. `env` and `projDir` are parameters, not process.env/PROJ, so this stays pure.
 */
export function resolveEnvKey(name, env, projDir) {
    const fromEnv = env[name]?.trim();
    if (fromEnv) return fromEnv;
    let text = '';
    try { text = fs.readFileSync(path.join(projDir, '.env'), 'utf8'); } catch { /* no .env beside package.json */ }
    return text.match(new RegExp(`^${name}=(.+)$`, 'm'))?.[1]?.trim() || undefined;
}

/** HTTP status of a one-token request to `model`; a server that does not answer inside `timeoutMs` is "ERR …", i.e. not answering. */
export async function modelStatus(model, key, { base = 'https://generativelanguage.googleapis.com', timeoutMs = 15_000 } = {}) {
    try {
        const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
            body: JSON.stringify({ contents: [{ parts: [{ text: 'hi' }] }], generationConfig: { maxOutputTokens: 1 } }),
            signal: AbortSignal.timeout(timeoutMs),
        });
        return r.status;
    } catch (e) { return `ERR ${e.message}`; }
}

/** Every answer body of the overlay, in screen order. `display: contents` gives the body no box of its own, so the size is the bubble's. */
export const SCREEN_EXPRESSION = `[...document.querySelectorAll('[data-answer-body]')].map((el, i) => { const b = el.parentElement.getBoundingClientRect(); return { order: i + 1, text: el.innerText ?? el.textContent, size: { w: Math.round(b.width), h: Math.round(b.height) } }; })`;

/** Runs SCREEN_EXPRESSION in the app's overlay page over its DevTools port (127.0.0.1 only). Throws with the reason. */
export async function readScreen(port, { fetchImpl = fetch, Socket = WebSocket, timeoutMs = 30_000 } = {}) {
    const targets = await (await fetchImpl(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(timeoutMs) })).json();
    const page = targets.find((t) => String(t.url).includes('window=overlay'));
    if (!page) throw new Error('no overlay page on the debug port');
    return new Promise((resolve, reject) => {
        const ws = new Socket(page.webSocketDebuggerUrl);
        const done = (fn, v) => { clearTimeout(timer); ws.close(); fn(v); };
        const timer = setTimeout(() => done(reject, new Error('the overlay page did not answer')), timeoutMs);
        ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: SCREEN_EXPRESSION, returnByValue: true } }));
        ws.onerror = () => done(reject, new Error('debug socket error'));
        ws.onmessage = (m) => {
            const j = JSON.parse(m.data);
            if (j.id !== 1) return;
            if (j.error || j.result?.exceptionDetails) return done(reject, new Error('the page refused the read'));
            done(resolve, j.result.result.value);
        };
    });
}

/** The preflight's probe line: stdout is the launcher log kept in the lab, so the heard words are counted, never quoted. */
export function heardDetail(heard) {
    return heard ? `${heard.length} characters heard` : 'no [Main] Live question line appeared';
}

/** One roster item as the run's timeline records it. `private` is what every writer of a tracked file goes by (pass record, report). */
export function timelineItem(item, startSec, clipSecs) {
    return { id: item.id, level: item.level, topic: item.topic, kind: item.kind ?? 'spoken', q: item.q, startSec, clipSecs, ...(item.problem ? { problem: item.problem } : {}), ...(item.chain ? { chain: item.chain } : {}), ...(item.long ? { long: true } : {}), ...(item.group ? { group: item.group } : {}), ...(item.private ? { private: true } : {}), ...(item.sealed ? { sealed: true } : {}) };
}

export function logSize(file) {
    try { return fs.statSync(file).size; } catch { return 0; }
}

/** Bytes [from, to) of a file as utf8; '' when the range is empty or the file is missing. */
export function logSince(file, from, to) {
    if (!fs.existsSync(file)) return '';
    const size = fs.statSync(file).size;
    const end = Math.min(to ?? size, size);
    if (end <= from) return '';
    const fd = fs.openSync(file, 'r');
    try {
        const buf = Buffer.alloc(end - from);
        fs.readSync(fd, buf, 0, buf.length, from);
        return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
}

const norm = (s) => new Set((String(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter((w) => w.length > 3));

/** The number of distinct content words (len > 3) — the unit `overlap` counts in. */
export const contentWordCount = (s) => norm(s).size;

/** Fraction of a's content words (len > 3) present in b. 0 when a has none. */
export function overlap(a, b) {
    const A = norm(a), B = norm(b);
    if (!A.size) return 0;
    let hit = 0;
    for (const w of A) if (B.has(w)) hit++;
    return hit / A.size;
}

/**
 * Poll a log file until every pattern has matched in the bytes appended after
 * fromOffset. Never throws: returns { ok, missing } so callers can report.
 */
export async function waitForLogLines(file, fromOffset, patterns, { timeoutMs = 90_000, pollMs = 500 } = {}) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        const text = logSince(file, fromOffset);
        const missing = patterns.filter((p) => !p.test(text));
        if (!missing.length) return { ok: true, missing: [] };
        if (Date.now() >= deadline) return { ok: false, missing };
        await sleep(pollMs);
    }
}

/**
 * The player process prints these two lines itself, right before and right after
 * SoundPlayer.PlaySync(): "PLAYSTART <epoch ms>" and "PLAYEND <epoch ms>". They are
 * the timeline's clock. Unanchored on purpose — PowerShell may prefix a BOM.
 */
export function playStartFromStdout(text) {
    const m = /PLAYSTART (\d+)/.exec(text);
    return m ? Number(m[1]) : null;
}
export function playEndFromStdout(text) {
    const m = /PLAYEND (\d+)/.exec(text);
    return m ? Number(m[1]) : null;
}

/** Copy the named files into destDir (created), skipping ones that do not exist. Returns the copied names. */
export function snapshotRun(destDir, files) {
    fs.mkdirSync(destDir, { recursive: true });
    const copied = [];
    for (const f of files) {
        if (!fs.existsSync(f)) continue;
        fs.copyFileSync(f, path.join(destDir, path.basename(f)));
        copied.push(path.basename(f));
    }
    return copied;
}
