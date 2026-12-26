import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { CallTimings } from './CallTimings';

const stat = (p50: number | null, p90: number | null, count = 0) => ({ count, p50, p90 });
const summary = {
    answers: 9, shown: 5, over5s: 2, failed: 1, neverShown: 3,
    steps: { deciding: stat(1200, 2400, 4), asking: stat(300, 800, 3), waiting: stat(null, null), firstWord: stat(5700, 5700, 1), total: stat(3100, 7200, 4) },
    writers: { '4 Live': 1, 'qwen-local': 2 },
    slow: [{ atMs: 65_400, totalMs: 7200, step: 'firstWord', stepMs: 6100 }, { atMs: 3_725_000, totalMs: 5400, step: null, stepMs: null }],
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
            ['Step', 'Answers', 'Typical', 'Slowest 10%'],
            ['Noticing and deciding', '4', '1.2 s', '2.4 s'],
            ['Getting the question ready (main and backup models)', '3', '0.3 s', '0.8 s'],
            ['Waiting for the model (main and backup models)', '0', '-', '-'],
            ['First word after deciding (4 Live, or not split)', '1', '5.7 s', '5.7 s'],
            ['Total', '4', '3.1 s', '7.2 s'],
        ]);
        expect(container.textContent).toContain('Over 5 s: 2 of 4 measured (1 not measured)');
        expect(container.textContent).toContain('Failed: 1');
        expect(container.textContent).toContain('Started but never shown: 3');
        expect(container.textContent).toContain('4 Live 1, qwen-local 2');
        expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual([
            'At 01:05: 7.2 s, mostly first word after deciding (6.1 s)',
            'At 62:05: 5.4 s',
        ]);
    });

    it('leaves out the counts that are zero and the slow list when there is none', async () => {
        stub({ ...summary, shown: 4, failed: 0, neverShown: 0, over5s: 0, slow: [] });
        const { container } = render(<CallTimings meetingId="m1" />);
        await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());
        expect(container.textContent).toContain('Over 5 s: 0 of 4 measured');
        expect(container.textContent).not.toMatch(/not measured|Failed|never shown|Slow answers/);
    });

    it('heads the slow list, keeps two answers of the same second apart, and writes a tiny time as under 0.1 s', async () => {
        const slow = { atMs: 65_400, totalMs: 7200, step: null, stepMs: null };
        stub({ ...summary, steps: { ...summary.steps, asking: stat(12, 49, 3) }, slow: [slow, slow] });
        const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
        const { container } = render(<CallTimings meetingId="m1" />);
        await waitFor(() => expect(screen.getByRole('table')).toBeTruthy());
        expect(screen.getByRole('heading', { name: 'Slow answers (over 5 s)' })).toBeTruthy();
        expect(screen.getAllByRole('listitem')).toHaveLength(2);
        expect(errors).not.toHaveBeenCalled();
        expect(container.textContent).toContain('under 0.1 sunder 0.1 s');
        expect(container.textContent).not.toContain('0.0 s');
        errors.mockRestore();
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
