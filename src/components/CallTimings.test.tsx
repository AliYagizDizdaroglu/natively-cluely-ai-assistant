import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { CallTimings } from './CallTimings';

const stat = (p50: number | null, p90: number | null) => ({ count: p50 === null ? 0 : 1, p50, p90 });
const summary = {
    answers: 3, shown: 3, over5s: 2,
    steps: { deciding: stat(1200, 2400), asking: stat(300, 800), waiting: stat(null, null), total: stat(3100, 7200) },
    writers: { '4 Live': 1, 'qwen-local': 2 },
    slow: [{ id: 6, totalMs: 7200, step: 'waiting', stepMs: 6100 }, { id: 9, totalMs: 5400, step: null, stepMs: null }],
};
const stub = (value: unknown) => { (window as any).electronAPI = { getCallTimings: async () => value }; };

describe('CallTimings', () => {
    afterEach(() => { cleanup(); delete (window as any).electronAPI; });

    it('shows the four steps (typical and slowest 10%), the count over 5 s, the writers and the slow answers', async () => {
        stub(summary);
        const { container } = render(<CallTimings meetingId="m1" />);
        await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());
        const rows = screen.getAllByRole('row').map((r) => Array.from(r.children).map((c) => c.textContent));
        expect(rows).toEqual([
            ['Step', 'Typical', 'Slowest 10%'],
            ['Noticing and deciding', '1.2 s', '2.4 s'],
            ['Asking', '0.3 s', '0.8 s'],
            ['Waiting for the model', '-', '-'],
            ['Total', '3.1 s', '7.2 s'],
        ]);
        expect(container.textContent).toContain('Over 5 s: 2 of 3');
        expect(container.textContent).toContain('4 Live 1, qwen-local 2');
        expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual([
            'Answer 6: 7.2 s, mostly waiting for the model (6.1 s)',
            'Answer 9: 5.4 s',
        ]);
    });

    it('shows nothing without a timing file, or without the call', async () => {
        stub(null);
        const a = render(<CallTimings meetingId="m1" />);
        await new Promise((r) => setTimeout(r, 0));
        expect(a.container.firstChild).toBeNull();
        (window as any).electronAPI = {};
        const b = render(<CallTimings meetingId="m2" />);
        await new Promise((r) => setTimeout(r, 0));
        expect(b.container.firstChild).toBeNull();
    });

    it('is placed in the meeting details view', async () => {
        const fs = await import('node:fs');
        const path = await import('node:path');
        expect(fs.readFileSync(path.join(__dirname, 'MeetingDetails.tsx'), 'utf8')).toContain('<CallTimings meetingId={meeting.id} />');
    });
});
