import { describe, expect, it } from 'vitest';
import {
  STORAGE_KEY,
  exportFileName,
  loadProgress,
  parseProgress,
  recordAnswer,
  saveProgress,
  serializeProgress,
  validateProgress,
  type KeyValueStore,
} from '../src/progress';
import type { Progress } from '../src/types';

const NOW = new Date('2026-12-02T09:15:00.000Z');

function memoryStore(initial: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const sample: Progress = {
  version: 1,
  updatedAt: '2026-12-02T09:15:00.000Z',
  cards: { 'practice/atomic-vs-sync': { box: 1, due: '2026-12-03', last: '2026-12-02', reviews: 1 } },
};

describe('validateProgress', () => {
  it('accepts a correct object', () => {
    expect(validateProgress(sample)).toBeNull();
  });
  it('rejects wrong version, box 5, bad date, negative reviews', () => {
    expect(validateProgress({ ...sample, version: 2 })).toMatch(/версия/);
    const bad = (patch: object) => ({ ...sample, cards: { x: { ...sample.cards['practice/atomic-vs-sync'], ...patch } } });
    expect(validateProgress(bad({ box: 5 }))).toMatch(/box/);
    expect(validateProgress(bad({ due: '2026-13-01' }))).toMatch(/due/);
    expect(validateProgress(bad({ last: 'вчера' }))).toMatch(/last/);
    expect(validateProgress(bad({ reviews: -1 }))).toMatch(/reviews/);
  });
});

describe('parseProgress', () => {
  it('rejects non-JSON', () => {
    expect(parseProgress('{oops')).toEqual({ ok: false, error: 'Это не JSON' });
  });
  it('export → import round trip gives the same object', () => {
    expect(parseProgress(serializeProgress(sample))).toEqual({ ok: true, progress: sample });
  });
});

describe('loadProgress / saveProgress', () => {
  it('missing key gives empty progress', () => {
    expect(loadProgress(memoryStore(), NOW)).toEqual({
      ok: true,
      progress: { version: 1, updatedAt: '2026-12-02T09:15:00.000Z', cards: {} },
    });
  });
  it('corrupted value is reported with the raw text and not overwritten', () => {
    const store = memoryStore({ [STORAGE_KEY]: '{"version":7}' });
    const result = loadProgress(store, NOW);
    expect(result).toMatchObject({ ok: false, raw: '{"version":7}' });
    expect(store.data[STORAGE_KEY]).toBe('{"version":7}');
  });
  it('save then load returns the same progress', () => {
    const store = memoryStore();
    expect(saveProgress(store, sample)).toBe(true);
    expect(loadProgress(store, NOW)).toEqual({ ok: true, progress: sample });
  });
  it('save returns false when storage throws (full or unavailable)', () => {
    const broken: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    expect(saveProgress(broken, sample)).toBe(false);
  });
});

describe('recordAnswer', () => {
  it('applies the Leitner answer and keeps other cards', () => {
    const p = recordAnswer(sample, 'spring/self-invocation', 'know', '2026-12-02', NOW);
    expect(p.cards['spring/self-invocation']).toEqual({ box: 1, due: '2026-12-03', last: '2026-12-02', reviews: 1 });
    expect(p.cards['practice/atomic-vs-sync']).toEqual(sample.cards['practice/atomic-vs-sync']);
    expect(p.updatedAt).toBe('2026-12-02T09:15:00.000Z');
  });
});

describe('exportFileName', () => {
  it('uses the local date', () => {
    expect(exportFileName('2026-12-02')).toBe('prep-progress-2026-12-02.json');
  });
});
