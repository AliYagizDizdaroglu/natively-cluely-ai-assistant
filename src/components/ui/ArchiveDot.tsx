import React, { useEffect, useState } from 'react';
import type { ArchiveStatus } from '../../types/electron';

const OFF: ArchiveStatus = { state: 'off', detail: 'no meeting is being recorded' };
const LOOK = {
    off: { dot: 'bg-transparent border-white/60', label: 'Not recording' },
    recording: { dot: 'bg-emerald-400 border-black/60', label: 'Recording' },
    silent: { dot: 'bg-amber-400 border-black/60', label: 'Recording' },
    failed: { dot: 'bg-red-500 border-white/80', label: 'Recording problem' },
} as const;

/**
 * The interview recorder's state, on the corner of the TopPill logo. Absolutely placed so it takes no layout room, and a
 * plain span so it never takes focus.
 */
export const ArchiveDot: React.FC = () => {
    const [status, setStatus] = useState<ArchiveStatus>(OFF);

    useEffect(() => {
        let mounted = true;
        let pushed = false; // a broadcast is newer than the answer to our question
        const unsubscribe = window.electronAPI?.onArchiveStatus?.((s) => { pushed = true; setStatus(s); });
        window.electronAPI?.getArchiveStatus?.()
            .then((s) => { if (mounted && !pushed && s) setStatus(s); })
            .catch(() => { /* main not ready: stays off */ });
        return () => { mounted = false; unsubscribe?.(); };
    }, []);

    const look = LOOK[status.state] ?? LOOK.off;
    const title = `${look.label}: ${status.detail}`;
    return (
        <span
            role="status"
            data-state={status.state}
            title={title}
            aria-label={title}
            className={`no-drag absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border ${look.dot}`}
        />
    );
};
