import { describe, it, expect, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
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
