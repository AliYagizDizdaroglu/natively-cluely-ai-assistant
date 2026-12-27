# THROWAWAY, LOCAL ONLY. Pause statistics of a human interview recording, for calibrating the
# turn tracker's silence constants. Rules of this script:
#   - the recording is chosen by INDEX in the Videos folder; its name is never printed;
#   - audio is decoded in a stream (PyAV) and reduced to 20 ms RMS values on the fly;
#     nothing is transcribed, uploaded, or written to disk;
#   - the only output is aggregate numbers.
# Method check first: the same analysis on a TTS clip with known pauses must reproduce them.
import sys, os, math
import numpy as np
import av

FRAME_MS = 20
RATE = 16000
FRAME = RATE * FRAME_MS // 1000
MIN_PAUSE_MS = 250      # a gap shorter than this is articulation, not a pause
MIN_SPEECH_MS = 100     # a blip shorter than this is not speech

def frame_db(path):
    """Yields one RMS value (dBFS) per 20 ms frame, decoding as a stream."""
    container = av.open(path)
    stream = container.streams.audio[0]
    resampler = av.AudioResampler(format='s16', layout='mono', rate=RATE)
    carry = np.zeros(0, dtype=np.int16)
    for frame in container.decode(stream):
        for f in resampler.resample(frame):
            arr = f.to_ndarray().reshape(-1).astype(np.int16)
            if carry.size:
                arr = np.concatenate([carry, arr])
            n = arr.size // FRAME
            if n:
                blocks = arr[: n * FRAME].astype(np.float64).reshape(n, FRAME)
                rms = np.sqrt(np.mean(blocks * blocks, axis=1))
                for r in rms:
                    yield 20 * math.log10(r / 32768 + 1e-9)
            carry = arr[n * FRAME:]
    container.close()

def runs(db, thresh):
    """Speech/pause runs from a threshold: returns (speech_runs_ms, pauses_ms, first_speech, last_speech)."""
    speech = db > thresh
    # smooth: fill gaps shorter than MIN_PAUSE with speech, drop blips shorter than MIN_SPEECH
    out_speech, out_pause = [], []
    i, n = 0, len(speech)
    segs = []  # (is_speech, start, end)
    while i < n:
        j = i
        while j < n and speech[j] == speech[i]:
            j += 1
        segs.append([bool(speech[i]), i, j])
        i = j
    # merge short pauses into speech
    merged = []
    for s in segs:
        if not s[0] and (s[2] - s[1]) * FRAME_MS < MIN_PAUSE_MS and merged and merged[-1][0]:
            merged[-1][2] = s[2]
            continue
        if s[0] and merged and merged[-1][0]:
            merged[-1][2] = s[2]
            continue
        merged.append(s)
    # drop short speech blips (turn them into pause and re-merge)
    cleaned = []
    for s in merged:
        if s[0] and (s[2] - s[1]) * FRAME_MS < MIN_SPEECH_MS:
            s = [False, s[1], s[2]]
        if cleaned and cleaned[-1][0] == s[0]:
            cleaned[-1][2] = s[2]
        else:
            cleaned.append(s)
    first = next((s[1] for s in cleaned if s[0]), None)
    last = next((s[2] for s in reversed(cleaned) if s[0]), None)
    if first is None:
        return [], [], None, None
    for s in cleaned:
        if s[1] < first or s[2] > last:
            continue
        ms = (s[2] - s[1]) * FRAME_MS
        (out_speech if s[0] else out_pause).append(ms)
    return out_speech, out_pause, first, last

def pct(a, p):
    if not a:
        return float('nan')
    s = sorted(a)
    return s[min(len(s) - 1, int(p * len(s)))]

def analyse(path, label):
    db = np.array(list(frame_db(path)))
    total_s = len(db) * FRAME_MS / 1000
    floor = np.percentile(db, 15)
    print(f'\n=== {label}: {total_s/60:.1f} min of audio, noise floor {floor:.1f} dBFS ===')
    for margin in (8, 12):
        thresh = max(floor + margin, -55)
        sp, pa, first, last = runs(db, thresh)
        speech_s = sum(sp) / 1000
        print(f'threshold floor+{margin} dB = {thresh:.1f} dBFS: speech {speech_s/60:.1f} min ({100*speech_s/max(total_s,1):.0f} %), {len(sp)} speech runs, {len(pa)} pauses >= {MIN_PAUSE_MS} ms')
        print(f'  speech run length: p50 {pct(sp,.5)/1000:.2f} s  p90 {pct(sp,.9)/1000:.2f} s  max {pct(sp,1)/1000:.1f} s')
        print(f'  pause length:      p50 {pct(pa,.5)/1000:.2f} s  p90 {pct(pa,.9)/1000:.2f} s')
        bins = [(250, 500), (500, 800), (800, 1100), (1100, 1500), (1500, 2000), (2000, 3000), (3000, 5000), (5000, 10000), (10000, 10**9)]
        row = '  pauses by length:'
        for lo, hi in bins:
            c = sum(1 for x in pa if lo <= x < hi)
            label_hi = f'{hi/1000:g}' if hi < 10**8 else '+'
            row += f'  {lo/1000:g}-{label_hi}s:{c}'
        print(row)
        mid = sum(1 for x in pa if 1100 <= x < 3000)
        long_ = sum(1 for x in pa if x >= 3000)
        print(f'  pauses a 1.1 s gate would end: {mid + long_} of {len(pa)}  — of which {mid} are 1.1-3 s (think-pause zone) and {long_} are >= 3 s')
        if label.startswith('calibration'):
            print('  pauses in order (s): ' + ' '.join(f'{x/1000:.2f}' for x in pa))

if __name__ == '__main__':
    golden = r'C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\scenario50-tts-local\S1Q02.wav'
    analyse(golden, 'calibration on S1Q02.wav (known pauses 0.90 0.50 0.44 0.94 0.48 0.92)')
    idx = int(sys.argv[1]) if len(sys.argv) > 1 else 10
    videos = os.path.join(os.environ['USERPROFILE'], 'Videos')
    files = sorted(
        (f for f in os.listdir(videos) if os.path.splitext(f)[1].lower() in ('.mkv', '.mp4', '.mov', '.flv', '.m4a', '.wav', '.mp3')),
        key=lambda f: os.path.getmtime(os.path.join(videos, f)))
    path = os.path.join(videos, files[idx - 1])
    analyse(path, f'recording #{idx} (name withheld)')
