import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import RollingTranscript from './RollingTranscript';

// The Deepgram backup's line on the System Audio channel: visible without a click.
afterEach(cleanup);
const refused = 'Deepgram refused: check key or credit. 4 Live is supplying the words';
const amber = 'Deepgram reconnecting, 4 Live is supplying the words';

describe('RollingTranscript: the backup line', () => {
    it('amber: the line stands where "Reconnecting" did', () => {
        render(<RollingTranscript text="" interviewerChannel={{ status: 'reconnecting', note: amber }} />);
        expect(screen.getByText(amber)).toBeTruthy();
        expect(screen.queryByText('Reconnecting')).toBeNull();
    });
    it('red: the line stands where the error title did, with or without an error text', () => {
        render(<RollingTranscript text="" interviewerChannel={{ status: 'failed', error: '401 refused', note: refused }} />);
        expect(screen.getByText(refused)).toBeTruthy();
        expect(screen.queryByText(/Authentication Failed/)).toBeNull();
        cleanup();
        render(<RollingTranscript text="" interviewerChannel={{ status: 'failed', note: 'No transcript' }} />);
        expect(screen.getByText('No transcript')).toBeTruthy();
    });
    it('without a note nothing changes', () => {
        render(<RollingTranscript text="" interviewerChannel={{ status: 'reconnecting' }} />);
        expect(screen.getByText('System: Reconnecting')).toBeTruthy();
    });
    it('amber alone keeps the transcript visible: a one-second drop hides nothing', () => {
        render(<RollingTranscript text="what is a mutex" interviewerChannel={{ status: 'reconnecting', note: amber }} />);
        expect(screen.getByText('what is a mutex')).toBeTruthy();
        expect(screen.getByText(amber)).toBeTruthy();
    });
});

describe('RollingTranscript: the backup line is readable', () => {
    const read = async (f: string) => (await import('node:fs')).readFileSync((await import('node:path')).join(__dirname, f), 'utf8');

    it('refused while 4 Live supplies the words: the words stay, the red line under them', () => {
        render(<RollingTranscript text="what is a mutex" interviewerChannel={{ status: 'failed', note: refused, standIn: true }} />);
        const words = screen.getByText('what is a mutex');
        expect(words.compareDocumentPosition(screen.getByText(refused)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
    it('both down: no words, as before; a failed microphone hides them too', () => {
        render(<RollingTranscript text="old words" interviewerChannel={{ status: 'failed', note: 'No transcript' }} />);
        expect(screen.queryByText('old words')).toBeNull();
        cleanup();
        render(<RollingTranscript text="old words" interviewerChannel={{ status: 'failed', note: refused, standIn: true }} microphoneChannel={{ status: 'failed', error: '401 x' }} />);
        expect(screen.queryByText('old words')).toBeNull();
    });
    it('amber and red lines sit outside the fading mask, on their own themed backing', () => {
        for (const [status, note, tone] of [['reconnecting', amber, 'stt-line-amber'], ['failed', refused, 'stt-line-red']] as const) {
            render(<RollingTranscript text="words" interviewerChannel={{ status, note }} />);
            const line = screen.getByText(note);
            expect(line.className).toContain(tone);
            for (let el: HTMLElement | null = line; el; el = el.parentElement) expect(el.getAttribute('style') ?? '').not.toContain('mask');
            cleanup();
        }
    });
    it('with the microphone failed too, the note wraps and is never cut', () => {
        render(<RollingTranscript text="" interviewerChannel={{ status: 'failed', note: refused }} microphoneChannel={{ status: 'failed', error: '401 x' }} />);
        expect(screen.getByText(refused).className).not.toMatch(/truncate|max-w-\[44%\]/);
    });
    it('the card shows the refusal wording, never "API key is invalid"', () => {
        for (const [note, title] of [[refused, refused], ['No transcript', 'Deepgram refused: check key or credit'], [undefined, 'Deepgram refused: check key or credit']] as const) {
            const { container } = render(<RollingTranscript text="" interviewerChannel={{ status: 'failed', error: '401 Deepgram refused: check key or credit (x)', note }} />);
            fireEvent.click(screen.getByLabelText('Expand error details'));
            expect(screen.getAllByText(title, { selector: 'p' })).toHaveLength(1);
            expect(container.textContent).not.toContain('API key is invalid');
            cleanup();
        }
    });
    it('has a light and a dark colour pair of at least 4.5:1 on its own backing', async () => {
        const css = await read('../../index.css');
        const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
            .map((v) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
        for (const tone of ['amber', 'red']) {
            const pick = (part: string) => [...css.matchAll(new RegExp(`--stt-${tone}-${part}: (#[0-9a-f]{6});`, 'g'))].map((m) => m[1]);
            const [text, back] = [pick('text'), pick('back')];
            expect([text.length, back.length]).toEqual([2, 2]);
            text.forEach((t, i) => {
                const [hi, lo] = [lum(t), lum(back[i])].sort((a, b) => b - a);
                expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
            });
        }
    });
    it('is fed the stand-in flag from the status event', async () => {
        const ui = await read('../NativelyInterface.tsx');
        expect(ui).toContain('setSttInterviewerStandIn(data.standIn === true)');
        expect(ui).toContain('standIn: sttInterviewerStandIn');
        const main = await read('../../../electron/main.ts');
        expect(main.match(/standIn: [bs]\??\.standIn/g)).toHaveLength(2);
    });
});
