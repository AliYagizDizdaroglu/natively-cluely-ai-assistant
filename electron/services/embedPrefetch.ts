import { isSmallTalk } from './smallTalk';

/**
 * Early knowledge-lookup embedding (2026-12-26). An interviewer's words are final ~700 ms before
 * the answer is dispatched, and the lookup's one embedding call takes ~470 ms p50: start it on the
 * final, hand the promise to the real call when it asks for the SAME text. Any other text is
 * today's call. Wraps the DOCUMENT embedding callback only (the one processQuestion uses).
 */
export interface EmbedPrefetchDeps {
    embed: (text: string) => Promise<number[]>;
    /** False when the lookup would not run (toggle off, no knowledge): no call is made. */
    wanted: () => boolean;
    /** Identity of the embedding provider: a vector is never reused across providers. */
    scope: () => string;
    log?: (line: string) => void;
    now?: () => number;
}

/** A turn's text grows final by final; a queued answer may still ask for the one before. */
const KEPT = 2;

/** Not worth an API call: nothing, small talk, or one or two words that do not ask anything. */
const cannotBeQuestion = (text: string): boolean =>
    !text || isSmallTalk(text) || (text.split(/\s+/).length < 3 && !text.endsWith('?'));

export function createEmbedPrefetch(deps: EmbedPrefetchDeps) {
    const log = deps.log ?? ((line: string) => console.log(line));
    const now = deps.now ?? Date.now;
    const kept = new Map<string, Promise<number[] | null>>();   // null = that call failed
    const keyOf = (text: string): string => `${deps.scope()}\u0000${text}`;

    return {
        /** Fire and forget, on the transcript path: never throws, never waits. */
        prefetch(turnText: string): void {
            try {
                const text = turnText.trim();   // the answer path trims the question the same way
                if (cannotBeQuestion(text) || !deps.wanted()) return;
                const key = keyOf(text);
                if (kept.has(key)) return;
                kept.set(key, (async () => deps.embed(text))().catch((): null => null));
                while (kept.size > KEPT) kept.delete(kept.keys().next().value as string);
            } catch (e) {
                log(`[EmbedPipe-timing] prefetch skipped: ${(e as Error)?.message}`);
            }
        },

        /** The real call. */
        async get(text: string): Promise<number[]> {
            const key = keyOf(text);
            const early = kept.get(key);
            const t0 = now();
            const vector = early ? await early : null;
            log(`[EmbedPipe-timing] prefetch ${vector ? 'hit' : 'miss'} waitedMs=${early ? now() - t0 : 0}`);
            if (vector) return vector;
            if (early) kept.delete(key);
            return deps.embed(text);
        },
    };
}
