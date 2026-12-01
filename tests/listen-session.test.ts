import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSession } from '../src/leitner';
import { createListenSession, startListenSession, type ListenSession } from '../src/listen-session';
import { loadProgress, recordAnswer, saveProgress, STORAGE_KEY } from '../src/progress';
import { createTtsEngine } from '../src/tts';
import { CODE_PLACEHOLDER } from '../src/tts-text';
import type { Card, CardsFile } from '../src/types';
import { MockSynth, MockUtterance, voice } from './helpers/mock-speech';

let synth: MockSynth;
const lockCalls: string[] = [];
const wakeLock = {
  supported: () => true,
  active: () => false,
  acquire: async () => void lockCalls.push('acquire'),
  release: async () => void lockCalls.push('release'),
  subscribe: () => () => {},
};

const card = (id: string, answer: string, topic = 'practice'): Card => ({ id, topic, question: `Вопрос ${id}?`, answer });
const CARDS = [
  card('practice/one', 'Коротко: первая карточка.\n```java\nint x;\n```\nКонец первой.'),
  card('practice/two', 'Вторая карточка.'),
  card('practice/three', 'Третья карточка.'),
];

function engine(): ReturnType<typeof createTtsEngine> {
  return createTtsEngine({
    synth: synth as never,
    Utterance: MockUtterance as never,
  });
}

/** Finish whatever is being spoken, phrase by phrase, until the engine stops speaking. */
function playOutCurrentCard(): void {
  for (let i = 0; i < 50; i++) {
    const before = synth.spoken.length;
    vi.advanceTimersByTime(3000);
    synth.end();
    if (synth.spoken.length === before) return;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  synth = new MockSynth();
  synth.voices = [voice('ru-RU')];
  lockCalls.length = 0;
});
afterEach(() => vi.useRealTimers());

function make(cards: Card[] = CARDS): { s: ListenSession; e: ReturnType<typeof engine> } {
  const e = engine();
  return { s: createListenSession({ cards, engine: e, wakeLock, gapMs: 1000 }), e };
}

describe('listen session: playing the queue', () => {
  it('start speaks the answer of the first card (question is not read, code replaced) synchronously', () => {
    const { s } = make();
    s.start();
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0].text).toBe('Коротко: первая карточка.');
    expect(s.snapshot()).toMatchObject({ status: 'playing', cardIndex: 0, total: 3 });
    expect(lockCalls).toEqual(['acquire']);
  });

  it('reads code as the placeholder and never the question', () => {
    const { s } = make();
    s.start();
    playOutCurrentCard();
    const said = synth.spoken.map((u) => u.text);
    expect(said).toContain(CODE_PLACEHOLDER);
    expect(said.join(' ')).not.toContain('Вопрос');
    expect(said.join(' ')).not.toContain('int x');
    s.dispose();
  });

  it('after the last phrase waits ~1 s, then moves to the next card by itself', () => {
    const { s } = make([CARDS[1], CARDS[2]]);
    s.start();
    vi.advanceTimersByTime(3000);
    synth.end(); // card 1 done
    expect(s.snapshot().cardIndex).toBe(0);
    expect(s.snapshot().status).toBe('playing');
    vi.advanceTimersByTime(999);
    expect(synth.spoken).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(s.snapshot().cardIndex).toBe(1);
    expect(synth.last.text).toBe('Третья карточка.');
  });

  it('after the last card: finished, speech off, wake lock released, listened count', () => {
    const { s } = make([CARDS[1], CARDS[2]]);
    s.start();
    playOutCurrentCard();
    vi.advanceTimersByTime(1000);
    playOutCurrentCard();
    expect(s.snapshot()).toMatchObject({ status: 'finished', listened: 2, total: 2 });
    expect(lockCalls.at(-1)).toBe('release');
  });

  it('an empty queue is finished right away', () => {
    const { s } = make([]);
    expect(s.snapshot()).toMatchObject({ status: 'finished', total: 0, listened: 0 });
  });
});

describe('listen session: controls', () => {
  it('next stops the current speech and starts the next card (also from idle)', () => {
    const { s } = make();
    s.start();
    s.next();
    expect(s.snapshot().cardIndex).toBe(1);
    vi.advanceTimersByTime(50);
    expect(synth.last.text).toBe('Вторая карточка.');
    expect(synth.calls).toContain('cancel');
  });

  it('prev goes back one card from its start; on the first card it restarts it', () => {
    const { s } = make();
    s.start();
    s.next();
    vi.advanceTimersByTime(50);
    s.prev();
    vi.advanceTimersByTime(50);
    expect(s.snapshot().cardIndex).toBe(0);
    expect(synth.last.text).toBe('Коротко: первая карточка.');
    s.prev();
    vi.advanceTimersByTime(50);
    expect(s.snapshot().cardIndex).toBe(0);
  });

  it('next on the last card finishes the session', () => {
    const { s } = make([CARDS[1]]);
    s.start();
    s.next();
    expect(s.snapshot().status).toBe('finished');
    expect(lockCalls.at(-1)).toBe('release');
  });

  it('pause keeps the card, resume continues the same phrase', () => {
    const { s } = make();
    s.start();
    playOutCurrentCardUntilPhrases(1);
    s.pause();
    expect(s.snapshot()).toMatchObject({ status: 'paused', cardIndex: 0 });
    const spokenBefore = synth.spoken.length;
    s.resume();
    expect(synth.spoken).toHaveLength(spokenBefore + 1);
    expect(synth.last.text).toBe(synth.spoken[spokenBefore - 1].text);
    expect(s.snapshot().status).toBe('playing');
  });

  it('pause during the 1 s gap holds the advance; resume moves on synchronously', () => {
    const { s } = make([CARDS[1], CARDS[2]]);
    s.start();
    vi.advanceTimersByTime(3000);
    synth.end();
    s.pause();
    vi.advanceTimersByTime(5000);
    expect(s.snapshot()).toMatchObject({ status: 'paused', cardIndex: 0 });
    s.resume();
    expect(s.snapshot()).toMatchObject({ status: 'playing', cardIndex: 1 });
    expect(synth.last.text).toBe('Третья карточка.');
  });

  it('stop is silence on the same card, releases the wake lock, start plays that card again', () => {
    const { s } = make();
    s.start();
    s.next();
    vi.advanceTimersByTime(50);
    s.stop();
    expect(s.snapshot()).toMatchObject({ status: 'idle', cardIndex: 1 });
    expect(lockCalls.at(-1)).toBe('release');
    vi.advanceTimersByTime(5000);
    const n = synth.spoken.length;
    s.start();
    expect(synth.spoken).toHaveLength(n + 1);
    expect(synth.last.text).toBe('Вторая карточка.');
    expect(lockCalls.at(-1)).toBe('acquire');
  });

  it('stop cancels the gap timer: no card change afterwards', () => {
    const { s } = make([CARDS[1], CARDS[2]]);
    s.start();
    vi.advanceTimersByTime(3000);
    synth.end();
    s.stop();
    vi.advanceTimersByTime(5000);
    expect(s.snapshot().cardIndex).toBe(0);
    expect(synth.spoken).toHaveLength(1);
  });

  it('dispose silences speech, releases the lock and ignores everything later', () => {
    const { s } = make();
    s.start();
    s.dispose();
    expect(synth.calls.at(-1)).toBe('cancel');
    expect(lockCalls.at(-1)).toBe('release');
    const seen = vi.fn();
    s.subscribe(seen);
    vi.advanceTimersByTime(5000);
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('listen session: interruptions', () => {
  it('an error when the next card starts (not-allowed) shows «interrupted»; resume continues that card', () => {
    const { s } = make([CARDS[1], CARDS[2]]);
    s.start();
    vi.advanceTimersByTime(3000);
    synth.end();
    vi.advanceTimersByTime(1000); // auto-advance to card 2
    synth.fail('not-allowed');
    expect(s.snapshot()).toMatchObject({ status: 'interrupted', cardIndex: 1 });
    s.resume();
    expect(s.snapshot().status).toBe('playing');
    expect(synth.last.text).toBe('Третья карточка.');
    expect(lockCalls.at(-1)).toBe('acquire');
  });

  it('an interruption mid-card keeps the card and phrase; wake lock stays held', () => {
    const { s } = make();
    s.start();
    synth.fail('network');
    expect(s.snapshot()).toMatchObject({ status: 'interrupted', cardIndex: 0 });
    expect(lockCalls).not.toContain('release');
  });
});

describe('listen mode never writes progress', () => {
  it('a full session with every control leaves prep-app.progress untouched and never calls record', () => {
    const file: CardsFile = {
      version: 1,
      topics: [{ id: 'practice', title: 'Практика' }],
      cards: [...CARDS, card('practice/future', 'Будущая.')],
    };
    const writes: string[] = [];
    const data: Record<string, string> = {};
    const store = {
      getItem: (k: string) => data[k] ?? null,
      setItem: (k: string, v: string) => {
        writes.push(k);
        data[k] = v;
      },
    };
    // seed a real progress: one card due today, one due in the future, the rest are new
    let progress = loadProgress(store, new Date(2026, 11, 1));
    if (!progress.ok) throw new Error('seed');
    let p = recordAnswer(progress.progress, 'practice/one', 'dont-know', '2026-12-01', new Date(2026, 11, 1));
    p = recordAnswer(p, 'practice/future', 'know', '2026-12-01', new Date(2026, 11, 1));
    saveProgress(store, p);
    writes.length = 0;
    const before = data[STORAGE_KEY];

    const record = vi.fn();
    const replaceProgress = vi.fn();
    const ctx = {
      file,
      progress: () => p,
      today: () => '2026-12-01',
      record,
      replaceProgress,
      navigate: vi.fn(),
    };

    const e = engine();
    const s = startListenSession(ctx, 'all', e, wakeLock, { gapMs: 1000 });
    // the queue is exactly buildSession: due first, then new, the future card is not read
    expect(s.cards.map((c) => c.id)).toEqual(buildSession(file.cards, p, 'all', '2026-12-01').map((c) => c.id));
    expect(s.cards.map((c) => c.id)).toEqual(['practice/one', 'practice/two', 'practice/three']);

    s.start();
    playOutCurrentCardUntilPhrases(1);
    s.pause();
    s.resume();
    s.next();
    vi.advanceTimersByTime(50);
    s.prev();
    vi.advanceTimersByTime(50);
    s.stop();
    s.start();
    for (let i = 0; i < 6; i++) {
      playOutCurrentCard();
      vi.advanceTimersByTime(1000);
    }
    expect(s.snapshot().status).toBe('finished');
    s.dispose();

    expect(record).not.toHaveBeenCalled();
    expect(replaceProgress).not.toHaveBeenCalled();
    expect(writes).toEqual([]);
    expect(data[STORAGE_KEY]).toBe(before);
  });

  it('a topic scope only takes that topic', () => {
    const file: CardsFile = {
      version: 1,
      topics: [{ id: 'practice', title: 'П' }, { id: 'spring', title: 'С' }],
      cards: [card('practice/one', 'А.'), card('spring/two', 'Б.', 'spring')],
    };
    const ctx = { file, progress: () => ({ version: 1 as const, updatedAt: '', cards: {} }), today: () => '2026-12-01' };
    const s = startListenSession(ctx, 'spring', engine(), wakeLock);
    expect(s.cards.map((c) => c.id)).toEqual(['spring/two']);
  });
});

/** Let `n` phrases of the current card finish (each takes a believable 3 s). */
function playOutCurrentCardUntilPhrases(n: number): void {
  for (let i = 0; i < n; i++) {
    vi.advanceTimersByTime(3000);
    synth.end();
  }
}
