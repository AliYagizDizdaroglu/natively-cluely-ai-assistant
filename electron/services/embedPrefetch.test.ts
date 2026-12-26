import { describe, it, expect, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { createEmbedPrefetch } from './embedPrefetch';
import { createInterviewerTurn } from './interviewerTurn';
import { pinSettledQuestion, lastInterviewerTurn } from '../llm/lastInterviewerTurn';
import { KnowledgeOrchestrator } from '../knowledge/KnowledgeOrchestrator';

// Invented text only.
const Q = 'How would you shard a large table?';

/** A distinct vector per text, so a wrong reuse is visible. */
const vec = (t: string): number[] => [t.length, t.charCodeAt(0), t.charCodeAt(t.length - 1)];

function make(over: { wanted?: () => boolean; scope?: () => string; embed?: (t: string) => Promise<number[]> } = {}) {
  const embed = vi.fn(over.embed ?? (async (t: string) => vec(t)));
  const lines: string[] = [];
  let clock = 0;
  const p = createEmbedPrefetch({
    embed,
    wanted: over.wanted ?? (() => true),
    scope: over.scope ?? (() => 'gemini'),
    log: (l) => lines.push(l),
    now: () => (clock += 5),
  });
  return { p, embed, lines };
}

describe('embed prefetch', () => {
  it('same text: one call, the same vector, a hit line', async () => {
    const { p, embed, lines } = make();
    p.prefetch(Q);
    expect(await p.get(Q)).toEqual(vec(Q));
    expect(embed).toHaveBeenCalledTimes(1);
    expect(lines).toEqual(['[EmbedPipe-timing] prefetch hit waitedMs=5']);
  });

  it('other text: a fresh call for the asked text, never the kept vector', async () => {
    const { p, embed, lines } = make();
    p.prefetch(Q);
    const other = `${Q} And why?`;
    expect(await p.get(other)).toEqual(vec(other));
    expect(embed.mock.calls.map((c) => c[0])).toEqual([Q, other]);
    expect(lines).toEqual(['[EmbedPipe-timing] prefetch miss waitedMs=0']);
  });

  it('failed prefetch: a fresh call answers, no unhandled rejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    let n = 0;
    const { p, embed, lines } = make({ embed: async (t) => { if (++n === 1) throw new Error('429'); return vec(t); } });
    p.prefetch(Q);
    await new Promise((r) => setTimeout(r, 20));
    expect(await p.get(Q)).toEqual(vec(Q));
    expect(embed).toHaveBeenCalledTimes(2);
    expect(lines.at(-1)).toMatch(/prefetch miss waitedMs=\d+/);
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
  });

  it('prefetch failing while the real call waits on it: falls back', async () => {
    let fail!: (e: Error) => void;
    let n = 0;
    const { p, embed } = make({ embed: (t) => (++n === 1 ? new Promise((_, rej) => { fail = rej; }) : Promise.resolve(vec(t))) });
    p.prefetch(Q);
    const got = p.get(Q);
    fail(new Error('timeout'));
    expect(await got).toEqual(vec(Q));
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('a synchronous throw stays inside prefetch; the real call still reports its own error', async () => {
    const { p } = make({ embed: () => { throw new Error('not ready'); } });
    expect(() => p.prefetch(Q)).not.toThrow();
    await expect(p.get(Q)).rejects.toThrow('not ready');
  });

  it('prefetch returns at once while the call is pending', () => {
    const { p } = make({ embed: () => new Promise<number[]>(() => {}) });
    expect(p.prefetch(Q)).toBeUndefined();
  });

  it('lookup not wanted: no call', () => {
    const { p, embed } = make({ wanted: () => false });
    p.prefetch(Q);
    expect(embed).not.toHaveBeenCalled();
  });

  it('skips empty, short non-questions and small talk; keeps a short question', () => {
    const { p, embed } = make();
    for (const t of ['', '   ', 'Okay.', 'Great, thanks.', 'Can you hear me okay?']) p.prefetch(t);
    expect(embed).not.toHaveBeenCalled();
    p.prefetch(' Why Kafka? ');
    expect(embed.mock.calls.map((c) => c[0])).toEqual(['Why Kafka?']);
  });

  it('the same text twice is one call; only the latest two are kept', async () => {
    const { p, embed } = make();
    const [a, b, c] = ['What is a mutex?', 'What is a semaphore?', 'What is a monitor?'];
    p.prefetch(a); p.prefetch(a);
    expect(embed).toHaveBeenCalledTimes(1);
    p.prefetch(b); p.prefetch(c);
    await p.get(b); await p.get(c);
    expect(embed).toHaveBeenCalledTimes(3);
    await p.get(a);
    expect(embed).toHaveBeenCalledTimes(4);
  });

  it('another provider since the prefetch: a fresh call', async () => {
    let provider = 'gemini';
    const { p, embed } = make({ scope: () => provider });
    p.prefetch(Q);
    provider = 'local';
    await p.get(Q);
    expect(embed).toHaveBeenCalledTimes(2);
  });
});

function orchestrator(opts: { resume?: boolean; nodes?: boolean; on?: boolean }) {
  const resume = opts.resume === false ? null : { id: 1, type: 'resume', source_uri: 'fixture', structured_data: { identity: { name: 'Ada' }, skills: [] as string[], experience: [] as string[] } };
  const node = { source_type: 'resume', category: 'experience', title: 'Sharding', text_content: 'Sharded a table', tags: [] as string[], embedding: [1, 0, 0] };
  const db: any = {
    initializeSchema() {},
    getDocumentByType: (t: string) => (t === 'resume' ? resume : null),
    getAllNodes: () => (opts.nodes === false ? [] : [node]),
  };
  const o = new KnowledgeOrchestrator(db);
  o.setEmbedFn(async () => [1, 0, 0]);
  if (opts.on !== false) o.setKnowledgeMode(true);
  return o;
}

describe('KnowledgeOrchestrator.wouldEmbedQuestion', () => {
  it('true only with the toggle on, a resume and nodes', () => {
    expect(orchestrator({}).wouldEmbedQuestion()).toBe(true);
    expect(orchestrator({ on: false }).wouldEmbedQuestion()).toBe(false);
    expect(orchestrator({ resume: false }).wouldEmbedQuestion()).toBe(false);
    expect(orchestrator({ nodes: false }).wouldEmbedQuestion()).toBe(false);
  });
});

describe('the turn text prefetched is the text the lookup embeds', () => {
  it('joined finals: one embed call for the whole path', async () => {
    const o = orchestrator({});
    const { p, embed } = make({ wanted: () => o.wouldEmbedQuestion() });
    o.setEmbedFn((t) => p.get(t));
    const turn = createInterviewerTurn();
    turn.final(' Say you have a huge orders table. ', 1000);
    p.prefetch(turn.currentText());
    turn.final('How would you shard it?', 1400);
    p.prefetch(turn.currentText());
    turn.detected('whisper', 1500);
    const d = turn.tick(20_000);
    if (d.kind !== 'dispatch') throw new Error(`expected a dispatch, got ${d.kind}`);
    const asked = lastInterviewerTurn(pinSettledQuestion('[INTERVIEWER]: How would you shard it?', d.text.trim()));
    await o.processQuestion(asked);
    expect(embed).toHaveBeenCalledTimes(2);   // the two prefetches, none for the lookup
    expect(embed.mock.calls[1][0]).toBe(asked);
  });

  it('no open turn: empty text', () => {
    expect(createInterviewerTurn().currentText()).toBe('');
  });
});

describe('main.ts wiring', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'main.ts'), 'utf8');

  it('the knowledge embed callback reads through the prefetch', () => {
    expect(src).toMatch(/setEmbedFn\(\(text: string\) => this\.embedPrefetch\.get\(text\)\)/);
  });

  it('every kept interviewer final prefetches, with and without the spotter, before the turn can dispatch', () => {
    // The call follows the CLOSED spotter block: as its `else` it never ran in Version 2 (merge slip, 2026-12-26).
    expect(src).toMatch(/marked\(id!, 'follow', at\);\r?\n\s*\}\r?\n\s*this\.embedPrefetch\.prefetch\(this\.turn\.currentText\(\)\);[^\n]*\n\s*\}\r?\n\s*this\.turnTick\(\);/);
  });

    it('a hung prefetch never delays the answer: the real call runs beside it and decides', async () => {
        let n = 0;
        const p = createEmbedPrefetch({ embed: () => (++n === 1 ? new Promise<number[]>(() => { /* hangs */ }) : Promise.resolve([2])), wanted: () => true, scope: () => 'g', log: () => { /* quiet */ } });
        p.prefetch('What is a deadlock?');
        await expect(p.get('What is a deadlock?')).resolves.toEqual([2]);
    });

    it('a prefetch that lands first is still used while the real call is open', async () => {
        let n = 0, land!: (v: number[]) => void;
        const p = createEmbedPrefetch({ embed: () => (++n === 1 ? new Promise<number[]>((r) => { land = r; }) : new Promise<number[]>(() => { /* slower */ })), wanted: () => true, scope: () => 'g', log: () => { /* quiet */ } });
        p.prefetch('What is a deadlock?');
        const got = p.get('What is a deadlock?');
        land([1]);
        await expect(got).resolves.toEqual([1]);
    });

    it('a failed prefetch is logged and the real call decides, its failure included', async () => {
        const lines: string[] = [];
        const p = createEmbedPrefetch({ embed: () => Promise.reject(new Error('429 quota')), wanted: () => true, scope: () => 'g', log: (l) => lines.push(l) });
        p.prefetch('What is a deadlock?');
        await expect(p.get('What is a deadlock?')).rejects.toThrow('429 quota');
        expect(lines.some((l) => /prefetch failed: 429 quota/.test(l))).toBe(true);
    });
});
