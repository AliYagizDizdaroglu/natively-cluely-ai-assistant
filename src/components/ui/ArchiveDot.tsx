import React, { useEffect, useState } from 'react';
import type { ArchiveStatus } from '../../types/electron';

const OFF: ArchiveStatus = { state: 'off', detail: 'no meeting is being recorded' };
// Shape as well as colour: off is a hollow ring, recording a disc, waiting a diamond, a problem a larger disc with "!".
const LOOK = {
    off: { dot: 'w-2.5 h-2.5 rounded-full bg-transparent border-white/60', label: 'Not recording', mark: '' },
    recording: { dot: 'w-2.5 h-2.5 rounded-full bg-emerald-400 border-black/60', label: 'Recording', mark: '' },
    silent: { dot: 'w-2.5 h-2.5 rounded-[2px] rotate-45 bg-amber-400 border-black/60', label: 'Waiting for sound', mark: '' },
    failed: { dot: 'w-3 h-3 rounded-full bg-red-600 border-white/80 text-white text-[9px] font-bold leading-none flex items-center justify-center', label: 'Audio problem', mark: '!' },
} as const;

/**
 * The interview recorder's state, on the corner of the TopPill logo. Absolutely placed so it takes no layout room, and a
 * plain span so it never takes focus. It covers a corner of the logo button, so a click on it does the button's action.
 */
export const ArchiveDot: React.FC<{ onClick?: () => void }> = ({ onClick }) => {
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
            data-archive-dot=""
            onClick={onClick}
            data-state={status.state}
            title={title}
            aria-label={title}
            className={`no-drag absolute -top-0.5 -right-0.5 border ${look.dot}`}
        >{look.mark}</span>
    );
};
