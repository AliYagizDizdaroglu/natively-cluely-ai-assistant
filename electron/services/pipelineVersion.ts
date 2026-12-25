// Which pipeline runs: Version 1 = today, Version 2 = 4 Live also spots questions (DESIGN-v2 section 4). Pure.

export type PipelineVersion = 1 | 2;
export type PipelineFallback = 'saved-invalid' | 'router-off' | 'router-model' | 'revive-off';
export interface PipelineChoice { version: PipelineVersion; source: 'env' | 'setting' | 'default'; fallback?: PipelineFallback }
/** What Version 2 needs: the Live router on, on the tool-mode model, and turn revive (else a "no" closes the turn before Groq answers). */
export interface PipelineCan { routerOn: boolean; toolModeRouter: boolean; reviveOn: boolean }
export interface PipelineStatus extends PipelineChoice { spotterDown?: true }

/** NATIVELY_PIPELINE: unset/empty = not set; 1 or 2. A bad value, or a 2 that cannot run, throws. A saved value never throws. */
export function resolvePipelineVersion(envRaw: string | undefined, saved: unknown, can: PipelineCan): PipelineChoice {
    const cannot: PipelineFallback | undefined = !can.routerOn ? 'router-off' : !can.toolModeRouter ? 'router-model' : !can.reviveOn ? 'revive-off' : undefined;
    if (envRaw !== undefined && envRaw !== '') {
        if (envRaw !== '1' && envRaw !== '2') throw new Error(`NATIVELY_PIPELINE=${JSON.stringify(envRaw)} is not allowed: use 1 or 2, or unset it`);
        if (envRaw === '2' && cannot) throw new Error(`NATIVELY_PIPELINE=2 cannot run: ${cannot}`);
        return { version: envRaw === '2' ? 2 : 1, source: 'env' };
    }
    if (saved === undefined) return { version: 1, source: 'default' };
    if (saved !== 1 && saved !== 2) return { version: 1, source: 'setting', fallback: 'saved-invalid' };
    if (saved === 2 && cannot) return { version: 1, source: 'setting', fallback: cannot };
    return { version: saved, source: 'setting' };
}

export function describePipeline(c: PipelineChoice): string {
    return `[Main] pipeline version: ${c.version} (${c.source})${c.fallback ? ` fallback=${c.fallback}` : ''}`;
}
