import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import SettingsPopup from './SettingsPopup';

type Status = { version: 1 | 2; source: 'env' | 'setting' | 'default'; fallback?: 'saved-invalid' | 'router-off' | 'router-model' | 'revive-off'; spotterDown?: true };

let status: Status;
let push: (s: Status) => void;
let setVersion: ReturnType<typeof vi.fn>;
let getStatus: ReturnType<typeof vi.fn>;

beforeEach(() => {
    status = { version: 1, source: 'default' };
    getStatus = vi.fn(async () => status);
    setVersion = vi.fn(async (v: 1 | 2) => (status = { version: v, source: 'setting' }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    (window as any).electronAPI = {
        getPipelineStatus: getStatus,
        getKeybinds: async (): Promise<unknown[]> => [],
        onKeybindsUpdate: () => () => {},
        setPipelineVersion: setVersion,
        onPipelineStatus: (cb: (s: Status) => void) => { push = cb; return () => {}; },
    };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (window as any).electronAPI; });

const mount = async () => { render(<SettingsPopup />); await act(async () => {}); };
const button = (v: 1 | 2) => screen.getByRole('button', { name: `Version ${v}` }) as HTMLButtonElement;
const chosen = () => ([1, 2] as const).filter((v) => button(v).getAttribute('aria-pressed') === 'true');

describe('SettingsPopup: pipeline version row', () => {
    it('shows the version main reports, with no note', async () => {
        status = { version: 2, source: 'setting' };
        await mount();
        expect(chosen()).toEqual([2]);
        expect(screen.queryByTestId('pipeline-note')).toBeNull();
    });
    it('sets the clicked version and shows what main returned', async () => {
        await mount();
        await act(async () => { fireEvent.click(button(2)); });
        expect(setVersion).toHaveBeenCalledWith(2);
        expect(chosen()).toEqual([2]);
    });
    it('shows main\'s answer, not the click, and says why', async () => {
        setVersion.mockImplementation(async () => ({ version: 1, source: 'setting', fallback: 'router-off' }));
        await mount();
        await act(async () => { fireEvent.click(button(2)); });
        expect(chosen()).toEqual([1]);
        expect(screen.getByTestId('pipeline-note').textContent).toBe('Version 2 cannot run: the Live router is off. Using Version 1.');
    });
    it.each([
        ['saved-invalid', 'The saved version was not valid. Using Version 1.'],
        ['router-model', 'Version 2 cannot run on this router model. Using Version 1.'],
        ['revive-off', 'Version 2 cannot run: turn revive is off. Using Version 1.'],
    ] as const)('fallback %s has its line', async (fallback, line) => {
        status = { version: 1, source: 'setting', fallback };
        await mount();
        expect(screen.getByTestId('pipeline-note').textContent).toBe(line);
    });
    it('is disabled and says so when the environment fixes the version', async () => {
        status = { version: 2, source: 'env' };
        await mount();
        expect(button(1).disabled).toBe(true);
        expect(button(2).disabled).toBe(true);
        expect(screen.getByTestId('pipeline-note').textContent).toBe('Fixed by NATIVELY_PIPELINE for this run.');
        await act(async () => { fireEvent.click(button(1)); });
        expect(setVersion).not.toHaveBeenCalled();
    });
    it('reads again on window focus and follows the pipeline-status broadcast', async () => {
        await mount();
        status = { version: 2, source: 'setting' };
        await act(async () => { fireEvent.focus(window); });
        expect(chosen()).toEqual([2]);
        await act(async () => { push({ version: 1, source: 'setting' }); });
        expect(chosen()).toEqual([1]);
    });
});
