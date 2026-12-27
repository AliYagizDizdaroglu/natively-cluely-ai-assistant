/**
 * Drill "out" (testset-v3 SPEC S3): a harness-only way to take whole services away from meeting start to meeting end.
 * NATIVELY_DRILL_OUT="<part>,<part>":
 *   router   4 Live never connects
 *   ear      the Live listener never connects (either model)
 *   groq     the question detector is refused with 429, without a request
 *   writers  every Google text request without an image fails with 503
 *   shots    every Google request with an image fails with 503, Gemma included
 *   embed    the lookup's embedding request fails
 *   google   all of the above except groq
 *
 * Refused like the other drills: packaged, then not-harness (NATIVELY_AUTOSTART_MEETING is not '1'), then parse. An unknown,
 * misspelt or repeated name arms nothing. Unarmed, every hook does what it did before.
 *
 * NATIVELY_DEBUG_PORT=<port> opens the page (DevTools protocol) port under the same two conditions.
 */
export type OutPart = 'router' | 'ear' | 'groq' | 'writers' | 'shots' | 'embed';
export interface DrillOutEnv { packaged: boolean; harness: boolean }
export interface DrillOutParse { ok: boolean; parts?: OutPart[]; reason?: 'packaged' | 'not-harness' | 'parse'; token?: string }

const GOOGLE: readonly OutPart[] = ['router', 'ear', 'writers', 'shots', 'embed'];
const NAMES: readonly string[] = [...GOOGLE, 'groq', 'google'];

const gate = (env: DrillOutEnv): 'packaged' | 'not-harness' | null => (env.packaged ? 'packaged' : !env.harness ? 'not-harness' : null);
const refuse = (reason: string, token = ''): void => console.error(`[Drill] refused reason=${reason}${reason === 'parse' ? ` ${token}` : ''}`);

export function parseDrillOut(spec: string, env: DrillOutEnv): DrillOutParse {
    const no = gate(env);
    if (no) return { ok: false, reason: no };
    const tokens = spec.split(',');
    const bad = tokens.find((t, i) => !NAMES.includes(t) || tokens.indexOf(t) !== i);
    if (bad !== undefined) return { ok: false, reason: 'parse', token: bad };
    return { ok: true, parts: [...new Set(tokens.flatMap((t) => (t === 'google' ? GOOGLE : [t as OutPart])))] };
}

/** The armed parts and how often each has fired. Empty = nothing armed. */
const armed = new Map<OutPart, number>();

/** Arm at meeting start. Drops what an earlier meeting armed, then logs `out armed` or `refused`. */
export function armDrillOut(spec: string, env: DrillOutEnv): boolean {
    armed.clear();
    const r = parseDrillOut(spec, env);
    if (!r.ok || !r.parts) { refuse(r.reason!, r.token); return false; }
    for (const p of r.parts) armed.set(p, 0);
    console.log(`[Drill] out armed ${spec}`);
    return true;
}

/** Totals at meeting end (and at a quit with the meeting open). Silent when nothing is armed. */
export function clearDrillOut(): void {
    for (const [p, n] of armed) console.log(`[Drill] out total part=${p} n=${n}`);
    armed.clear();
}

/** A hook's question, asked where the request would go out: is this part out? A yes is counted, and logged (first five, then every tenth). */
export function drillOutFired(part: OutPart): boolean {
    const before = armed.get(part);
    if (before === undefined) return false;
    const n = before + 1;
    armed.set(part, n);
    if (n <= 5 || n % 10 === 0) console.log(`[Drill] out fired part=${part} n=${n}`);
    return true;
}

/** An inline or file image anywhere in a request's contents (a string, a part, a list of parts or of turns). */
const hasImage = (c: any): boolean =>
    Array.isArray(c) ? c.some(hasImage) : !!c && typeof c === 'object' && (!!c.inlineData || !!c.fileData || hasImage(c.parts));

const unavailable = () => Object.assign(new Error('{"error":{"code":503,"message":"drill: out","status":"UNAVAILABLE"}}'), { name: 'ApiError', status: 503 });

/** Every Google client LLMHelper builds goes through here. Variable unset: the client is returned untouched. */
export function drillGoogleClient<T>(client: T): T {
    if (!process.env.NATIVELY_DRILL_OUT) return client;
    const models = (client as any).models;
    for (const method of ['generateContent', 'generateContentStream']) {
        const real = models[method];
        if (typeof real !== 'function') continue;
        models[method] = async (args: any) => {
            if (drillOutFired(hasImage(args?.contents) ? 'shots' : 'writers')) throw unavailable();
            return real.call(models, args);
        };
    }
    return client;
}

/** The port to open for the runner, or null. A refusal is logged; an unset variable is silent. */
export function drillDebugPort(spec: string | undefined, env: DrillOutEnv): string | null {
    if (!spec) return null;
    const no = gate(env);
    if (no) { refuse(no); return null; }
    if (!/^[1-9]\d{0,4}$/.test(spec) || Number(spec) > 65535) { refuse('parse', spec); return null; }
    console.log(`[Drill] debug port ${spec}`);
    return spec;
}
