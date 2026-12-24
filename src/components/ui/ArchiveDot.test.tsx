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
        expect(dot().getAttribute('title')).toBe('Waiting for sound: no sound from you yet');
        push({ state: 'recording', detail: 'recording both sides' });
        expect(dot().getAttribute('data-state')).toBe('recording');
        push({ state: 'failed', detail: 'your track stopped recording' });
        expect(dot().getAttribute('title')).toBe('Audio problem: your track stopped recording');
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

    it('says "Recording" only when audio has arrived, and the states differ by more than colour', async () => {
        const { push } = api(Promise.resolve({ state: 'off', detail: 'no meeting is being recorded' }));
        render(<ArchiveDot />);
        const looks: string[] = [];
        for (const state of ['off', 'recording', 'silent', 'failed'] as const) {
            push({ state, detail: 'd' });
            if (state !== 'recording') expect(dot().getAttribute('title')).not.toMatch(/^Recording/);
            expect(dot().getAttribute('data-archive-dot')).not.toBeNull();
            looks.push(dot().className.replace(/(bg|border)-[\w/-]+/g, '') + dot().textContent);
        }
        expect(dot().textContent).toBe('!');
        expect(looks[2]).not.toBe(looks[1]);
        expect(looks[3]).not.toBe(looks[1]);
    });

    it('a click on the dot reaches the logo\'s action', () => {
        (window as any).electronAPI = {};
        const onClick = vi.fn();
        render(<ArchiveDot onClick={onClick} />);
        dot().click();
        expect(onClick).toHaveBeenCalledTimes(1);
    });
});
