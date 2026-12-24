/**
 * Energy-based VAD over the interviewer's desktop-audio channel.
 * Pure — no timers, no I/O; free of Node-only imports other than Buffer so it
 * can also run inside the replay fixture extractor. main.ts (Task 8) pushes
 * 20 ms PCM chunks as they are captured and feeds speaking()/changed events
 * to the interviewer turn tracker (electron/services/interviewerTurn.ts).
 */

export interface EnergyVadOptions {
    sampleRate: number;
    frameMs?: number;
    hangoverMs?: number;
    marginDb?: number;
    floorDbfs?: number;
    historySec?: number;
    recentSec?: number;
}

export interface VadUpdate {
    speaking: boolean;
    changed: boolean;
    at: number;
}

export interface EnergyVad {
    push(pcm16: Buffer, at: number): VadUpdate;
    speaking(): boolean;
    thresholdDbfs(): number;
}

/** RMS level of `samples` little-endian int16 samples starting at byte `offset`, as dBFS relative to full scale. True silence (rms 0) reads as −100. */
export function frameDbfs(pcm16: Buffer, offset: number, samples: number): number {
    let sumSquares = 0;
    for (let i = 0; i < samples; i++) {
        const sample = pcm16.readInt16LE(offset + i * 2);
        sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / samples);
    if (rms === 0) return -100;
    return 20 * Math.log10(rms / 32768);
}

export function createEnergyVad(opts: EnergyVadOptions): EnergyVad {
    const frameMs = opts.frameMs ?? 20;
    const hangoverMs = opts.hangoverMs ?? 250; // measured TTS pauses are >= 0.42 s; a gap must clear this to read as a pause, not articulation
    const marginDb = opts.marginDb ?? 10;
    const floorDbfs = opts.floorDbfs ?? -45; // -45 dBFS = 185 RMS is the native module's own speech-start threshold
    const historySec = opts.historySec ?? 30; // noise floor = 15th percentile over the trailing 30 s of quiet frames
    // Steady noise above floorDbfs makes every frame loud, so the quiet history never learns it. A second floor, the
    // 2nd percentile of ALL frames of the last 5 s, catches it. Measured 23-24 Dec 2026: longer windows or higher
    // percentiles gave false stops in pause-free speech. Ceiling: sound that stays within marginDb of its own 2nd percentile for this long reads as noise.
    const recentSec = opts.recentSec ?? 5;

    const frameSamples = Math.round((opts.sampleRate * frameMs) / 1000);
    const frameBytes = frameSamples * 2;
    const historyCapacity = Math.round((historySec * 1000) / frameMs);
    const recentCapacity = Math.round((recentSec * 1000) / frameMs);

    const history: number[] = []; // ring buffer of frame dBFS levels, oldest first, capped at historyCapacity
    const recent: number[] = []; // the same, for every frame loud or quiet, capped at recentCapacity
    let leftover = Buffer.alloc(0); // a partial frame carried over from the previous push
    let isSpeaking = false;
    let lastLoudEnd = -Infinity; // end time of the most recent loud frame; only read while isSpeaking, which is only ever set alongside it

    /** The p-th quantile of `levels`; −100 when empty. */
    function percentile(levels: number[], p: number): number {
        if (levels.length === 0) return -100;
        const sorted = [...levels].sort((a, b) => a - b);
        return sorted[Math.floor(p * sorted.length)];
    }

    /** The higher of the quiet-history floor and, once its window is full, the recent all-frames floor. */
    function noiseFloor(): number {
        const quiet = percentile(history, 0.15);
        return recent.length < recentCapacity ? quiet : Math.max(quiet, percentile(recent, 0.02));
    }

    function threshold(): number {
        return Math.max(noiseFloor() + marginDb, floorDbfs);
    }

    function recordLevel(levels: number[], capacity: number, level: number): void {
        levels.push(level);
        if (levels.length > capacity) levels.shift();
    }

    function push(pcm16: Buffer, at: number): VadUpdate {
        const working = leftover.length > 0 ? Buffer.concat([leftover, pcm16]) : pcm16;
        const n = Math.floor(working.length / frameBytes);
        leftover = Buffer.from(working.subarray(n * frameBytes)); // own the bytes; the caller's buffer may be reused after this call returns

        let lastTransition: VadUpdate | null = null;

        for (let k = 0; k < n; k++) {
            const frameEnd = at - (n - 1 - k) * frameMs;
            const level = frameDbfs(working, k * frameBytes, frameSamples);
            const loud = level >= threshold(); // against history so far — the frame being judged is not yet in it
            if (!loud) recordLevel(history, historyCapacity, level); // the quiet history takes only frames judged quiet; after a false stop those can include speech
            recordLevel(recent, recentCapacity, level);

            if (loud) {
                lastLoudEnd = frameEnd;
                if (!isSpeaking) {
                    isSpeaking = true;
                    lastTransition = { speaking: true, changed: true, at: frameEnd };
                }
            } else if (isSpeaking && frameEnd - lastLoudEnd >= hangoverMs) {
                isSpeaking = false;
                lastTransition = { speaking: false, changed: true, at: lastLoudEnd }; // stamped when the voice actually stopped, not when the hangover expired
            }
        }

        return lastTransition ?? { speaking: isSpeaking, changed: false, at };
    }

    return {
        push,
        speaking: () => isSpeaking,
        thresholdDbfs: () => threshold(),
    };
}
