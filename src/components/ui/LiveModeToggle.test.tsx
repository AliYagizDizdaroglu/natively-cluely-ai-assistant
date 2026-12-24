import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';

const hookState: {
    mode: 'off' | 'suggest' | 'auto';
    status: { state: string; reason?: string };
    setLiveMode: (m: any) => Promise<void>;
    cycle: () => void;
} = { mode: 'off', status: { state: 'idle' }, setLiveMode: vi.fn(async () => {}), cycle: vi.fn() };

vi.mock('../../hooks/useLiveMode', () => ({
    useLiveMode: () => hookState,
}));

import { LiveModeToggle } from './LiveModeToggle';

const appearance = { chipStyle: {}, pillStyle: {}, iconStyle: {} } as any;

describe('LiveModeToggle (three-state)', () => {
    it('shows OFF when off', () => {
        hookState.mode = 'off';
        hookState.status = { state: 'idle' };
        render(<LiveModeToggle appearance={appearance} />);
        expect(screen.getByText('Live: OFF')).toBeTruthy();
    });

    it('shows Suggest and explains chip-click behavior in the tooltip', () => {
        hookState.mode = 'suggest';
        hookState.status = { state: 'connected' };
        render(<LiveModeToggle appearance={appearance} />);
        expect(screen.getByText('Live: Suggest')).toBeTruthy();
        expect(screen.getByRole('button').getAttribute('title')).toMatch(/chip you click/i);
    });

    it('shows Auto and explains hands-free behavior', () => {
        hookState.mode = 'auto';
        hookState.status = { state: 'connected' };
        render(<LiveModeToggle appearance={appearance} />);
        expect(screen.getByText('Live: Auto')).toBeTruthy();
        expect(screen.getByRole('button').getAttribute('title')).toMatch(/hands-free/i);
    });

    it('hard-fail is VISIBLE: reason + auto-retry note in the tooltip when a mode is active', () => {
        hookState.mode = 'auto';
        hookState.status = { state: 'failed', reason: 'quota exceeded' };
        render(<LiveModeToggle appearance={appearance} />);
        const title = screen.getByRole('button').getAttribute('title') || '';
        expect(title).toContain('quota exceeded');
        expect(title).toContain('auto-retrying');
    });
});

describe('LiveModeToggle: pipeline sentences', () => {
    const TODAY = 'Auto: detected questions are answered hands-free. Click to cycle Off → Suggest → Auto.';
    const FAILED = 'Live Mode failed: quota exceeded — auto-retrying every 15s; answers still work via the standard pipeline.';
    const DOWN = 'Version 2 is running without its question spotter; the standard checks still work.';
    const titleWith = async (status: unknown, state = 'connected') => {
        hookState.mode = 'auto';
        hookState.status = { state, reason: 'quota exceeded' };
        let push: (s: unknown) => void = () => {};
        (window as any).electronAPI = { getPipelineStatus: async () => status, onPipelineStatus: (cb: (s: unknown) => void) => { push = cb; return () => {}; } };
        const view = render(<LiveModeToggle appearance={appearance} />);
        await act(async () => {});
        const title = () => view.getByRole('button').getAttribute('title');
        return { title, push: async (s: unknown) => { await act(async () => { push(s); }); } };
    };
    afterEach(() => { cleanup(); delete (window as any).electronAPI; });

    it('with neither a fallback nor spotterDown the tooltip is exactly today\'s', async () => {
        expect((await titleWith({ version: 2, source: 'setting' })).title()).toBe(TODAY);
    });
    it('adds one sentence for a fallback', async () => {
        expect((await titleWith({ version: 1, source: 'setting', fallback: 'revive-off' })).title())
            .toBe(`${TODAY} Running Version 1 instead of the saved choice (revive-off).`);
    });
    it('adds one sentence for spotterDown, also on the failed tooltip, and drops it when the broadcast clears it', async () => {
        const t = await titleWith({ version: 2, source: 'setting', spotterDown: true }, 'failed');
        expect(t.title()).toBe(`${FAILED} ${DOWN}`);
        await t.push({ version: 2, source: 'setting' });
        expect(t.title()).toBe(FAILED);
    });
});
