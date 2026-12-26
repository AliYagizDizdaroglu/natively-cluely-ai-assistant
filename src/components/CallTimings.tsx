import React, { useEffect, useState } from 'react';

// Where the wait went in this meeting's answers (electron/services/callTimings.ts). Renders nothing without a timing file.
interface Stat { count: number; p50: number | null; p90: number | null }
interface Summary {
    answers: number;
    shown: number;
    over5s: number;
    steps: Record<'deciding' | 'asking' | 'waiting' | 'total', Stat>;
    writers: Record<string, number>;
    slow: Array<{ id: number; totalMs: number; step: 'deciding' | 'asking' | 'waiting' | null; stepMs: number | null }>;
}

const STEPS = { deciding: 'Noticing and deciding', asking: 'Asking', waiting: 'Waiting for the model', total: 'Total' } as const;
const secs = (ms: number | null) => ms === null ? '-' : `${(ms / 1000).toFixed(1)} s`;

export const CallTimings: React.FC<{ meetingId: string }> = ({ meetingId }) => {
    const [summary, setSummary] = useState<Summary | null>(null);
    useEffect(() => {
        let live = true;
        setSummary(null);
        window.electronAPI?.getCallTimings?.(meetingId)?.then((s: Summary | null) => { if (live) setSummary(s); }).catch(() => {});
        return () => { live = false; };
    }, [meetingId]);
    if (!summary) return null;

    return (
        <section className="mt-8 pt-6 border-t border-border-subtle">
            <h2 className="text-lg font-semibold text-text-primary mb-4">Answer timing</h2>
            <table className="w-full text-sm text-text-secondary mb-4">
                <thead>
                    <tr className="text-xs text-text-tertiary border-b border-border-subtle">
                        <th className="text-left font-medium py-1.5">Step</th>
                        <th className="text-right font-medium py-1.5">Typical</th>
                        <th className="text-right font-medium py-1.5">Slowest 10%</th>
                    </tr>
                </thead>
                <tbody>
                    {(Object.keys(STEPS) as Array<keyof typeof STEPS>).map((k) => (
                        <tr key={k} className="border-b border-border-subtle">
                            <td className="py-1.5">{STEPS[k]}</td>
                            <td className="text-right font-mono">{secs(summary.steps[k].p50)}</td>
                            <td className="text-right font-mono">{secs(summary.steps[k].p90)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-sm text-text-secondary">Over 5 s: {summary.over5s} of {summary.shown}</p>
            <p className="text-sm text-text-secondary">Answered by: {Object.entries(summary.writers).map(([w, n]) => `${w} ${n}`).join(', ') || '-'}</p>
            {summary.slow.length > 0 && (
                <ul className="mt-3 space-y-1">
                    {summary.slow.map((s) => (
                        <li key={s.id} className="text-sm text-text-secondary">
                            {`Answer ${s.id}: ${secs(s.totalMs)}${s.step ? `, mostly ${STEPS[s.step].toLowerCase()} (${secs(s.stepMs)})` : ''}`}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
};
