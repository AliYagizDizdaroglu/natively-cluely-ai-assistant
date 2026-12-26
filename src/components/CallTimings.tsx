import React, { useEffect, useState } from 'react';

// Where the wait went in this meeting's answers (electron/services/callTimings.ts). Renders nothing without a timing file.
interface Stat { count: number; p50: number | null; p90: number | null }
interface Summary {
    answers: number;
    shown: number;
    over5s: number;
    failed: number;
    neverShown: number;
    steps: Record<keyof typeof STEPS, Stat>;
    writers: Record<string, number>;
    slow: Array<{ atMs: number; totalMs: number; step: keyof typeof STEPS | null; stepMs: number | null }>;
}

// The row says which answers it covers (callTimings.ts stepsOf): a 4 Live answer is never "asked"; SHORT is for the slow list.
const STEPS = { deciding: 'Noticing and deciding', asking: 'Getting the question ready (main and backup models)', waiting: 'Waiting for the model (main and backup models)', firstWord: 'First word after deciding (4 Live, or not split)', total: 'Total' } as const;
const SHORT: Record<keyof typeof STEPS, string> = { deciding: 'noticing and deciding', asking: 'getting the question ready', waiting: 'waiting for the model', firstWord: 'first word after deciding', total: 'total' };
const secs = (ms: number | null) => ms === null ? '-' : ms < 50 ? 'under 0.1 s' : `${(ms / 1000).toFixed(1)} s`;
const into = (ms: number) => `${String(Math.floor(ms / 60_000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export const CallTimings: React.FC<{ meetingId: string }> = ({ meetingId }) => {
    const [summary, setSummary] = useState<Summary | null>(null);
    useEffect(() => {
        let live = true;
        setSummary(null);
        window.electronAPI?.getCallTimings?.(meetingId)?.then((s: Summary | null) => { if (live) setSummary(s); }).catch(() => {});
        return () => { live = false; };
    }, [meetingId]);
    if (!summary) return null;
    const unmeasured = summary.shown - summary.steps.total.count;

    return (
        <section className="mt-8 pt-6 border-t border-border-subtle">
            <h2 className="text-lg font-semibold text-text-primary mb-4">Answer timing</h2>
            <table className="w-full text-sm text-text-secondary mb-4">
                <thead>
                    <tr className="text-xs text-text-tertiary border-b border-border-subtle">
                        <th className="text-left font-medium py-1.5">Step</th>
                        <th className="text-right font-medium py-1.5">Answers</th>
                        <th className="text-right font-medium py-1.5">Typical</th>
                        <th className="text-right font-medium py-1.5">Slowest 10%</th>
                    </tr>
                </thead>
                <tbody>
                    {(Object.keys(STEPS) as Array<keyof typeof STEPS>).filter((k) => k !== 'firstWord' || summary.steps.firstWord.count > 0).map((k) => (
                        <tr key={k} className="border-b border-border-subtle">
                            <td className="py-1.5">{STEPS[k]}</td>
                            <td className="text-right font-mono">{summary.steps[k].count}</td>
                            <td className="text-right font-mono">{secs(summary.steps[k].p50)}</td>
                            <td className="text-right font-mono">{secs(summary.steps[k].p90)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-sm text-text-secondary">{`Over 5 s: ${summary.over5s} of ${summary.steps.total.count} measured${unmeasured > 0 ? ` (${unmeasured} not measured)` : ''}`}</p>
            {summary.failed > 0 && <p className="text-sm text-text-secondary">Failed: {summary.failed}</p>}
            {summary.neverShown > 0 && <p className="text-sm text-text-secondary">Started but never shown: {summary.neverShown}</p>}
            <p className="text-sm text-text-secondary">Answered by: {Object.entries(summary.writers).map(([w, n]) => `${w} ${n}`).join(', ') || '-'}</p>
            {summary.slow.length > 0 && (
                <>
                    <h3 className="mt-4 mb-1 text-sm font-semibold text-text-primary">Slow answers (over 5 s)</h3>
                    <ul className="space-y-1">
                        {summary.slow.map((s, i) => (
                            <li key={`${s.atMs}-${i}`} className="text-sm text-text-secondary">
                                {`At ${into(s.atMs)}: ${secs(s.totalMs)}${s.step ? `, mostly ${SHORT[s.step]} (${secs(s.stepMs)})` : ''}`}
                            </li>
                        ))}
                    </ul>
                </>
            )}
        </section>
    );
};
