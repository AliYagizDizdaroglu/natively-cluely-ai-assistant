import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArchiveDot } from './ArchiveDot';

type Status = { state: 'off' | 'recording' | 'silent' | 'failed'; detail: string };

const api = (initial: Promise<Status>) => {
    let push: (s: Status) => void = () => {};
    const off = vi.fn();
    (window as any).electronAPI = {
        getArchiveStatus: () => initial,
        onArchiveStatus: (cb: (s: Status) => void) => { push = cb; return off; },
    };
    return { push: (s: Status) => act(() => push(s)), off };
};
afterEach(() => { delete (window as any).electronAPI; });
const dot = () => screen.getByRole('status');

describe('ArchiveDot', () => {
    it('shows the state main already has when the renderer loads, then follows the broadcasts', async () => {
        const { push, off } = api(Promise.resolve({ state: 'silent', detail: 'no sound from you yet' }));
        const { unmount } = render(<ArchiveDot />);
        await waitFor(() => expect(dot().getAttribute('data-state')).toBe('silent'));
        expect(dot().getAttribute('title')).toBe('Recording: no sound from you yet');
        push({ state: 'recording', detail: 'recording both sides' });
        expect(dot().getAttribute('data-state')).toBe('recording');
        push({ state: 'failed', detail: 'your track stopped recording' });
        expect(dot().getAttribute('title')).toBe('Recording problem: your track stopped recording');
        unmount();
        expect(off).toHaveBeenCalled();
    });

    it('a broadcast that arrives before the first answer is not overwritten by it', async () => {
        let answer: (s: Status) => void = () => {};
        const { push } = api(new Promise<Status>((r) => { answer = r; }));
        render(<ArchiveDot />);
        push({ state: 'recording', detail: 'recording both sides' });
        await act(async () => { answer({ state: 'off', detail: 'no meeting is being recorded' }); });
        expect(dot().getAttribute('data-state')).toBe('recording');
    });

    it('is off without an answer from main, cannot take focus and takes no layout room', () => {
        (window as any).electronAPI = {};
        render(<ArchiveDot />);
        expect(dot().getAttribute('data-state')).toBe('off');
        expect(dot().getAttribute('title')).toContain('Not recording');
        expect(dot().getAttribute('tabindex')).toBeNull();
        expect(dot().tagName).toBe('SPAN');
        expect(dot().className).toContain('absolute');
        expect(dot().className).toContain('no-drag'); // otherwise the drag region swallows the hover and the tooltip
    });
});
