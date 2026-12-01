import { describe, expect, it } from 'vitest';
import { answer, buildSession, countCards, isDue, nextQueue } from '../src/leitner';
import type { Card, CardState, Progress } from '../src/types';

const T = '2026-12-02';
const st = (box: number, due = T, reviews = 3): CardState => ({ box, due, last: '2026-11-20', reviews });

describe('answer', () => {
  it('new card: «Знаю» and «С трудом» both give box 1, due tomorrow', () => {
    expect(answer(undefined, 'know', T)).toEqual({ box: 1, due: '2026-12-03', last: T, reviews: 1 });
    expect(answer(undefined, 'hard', T)).toEqual({ box: 1, due: '2026-12-03', last: T, reviews: 1 });
  });
  it('new card: «Не знаю» gives box 0, due today', () => {
    expect(answer(undefined, 'dont-know', T)).toEqual({ box: 0, due: T, last: T, reviews: 1 });
  });
  it('«Знаю» moves to the next box', () => {
    expect(answer(st(0), 'know', T)).toMatchObject({ box: 1, due: '2026-12-03' });
    expect(answer(st(1), 'know', T)).toMatchObject({ box: 2, due: '2026-12-05' });
    expect(answer(st(2), 'know', T)).toMatchObject({ box: 3, due: '2026-12-09' });
    expect(answer(st(3), 'know', T)).toMatchObject({ box: 4, due: '2026-12-23' });
  });
  it('«Знаю» in box 4 stays in box 4, 21 days', () => {
    expect(answer(st(4), 'know', T)).toMatchObject({ box: 4, due: '2026-12-23' });
  });
  it('«С трудом» keeps the box, but at least 1', () => {
    expect(answer(st(0), 'hard', T)).toMatchObject({ box: 1, due: '2026-12-03' });
    expect(answer(st(3), 'hard', T)).toMatchObject({ box: 3, due: '2026-12-09' });
    expect(answer(st(4), 'hard', T)).toMatchObject({ box: 4, due: '2026-12-23' });
  });
  it('«Не знаю» from any box gives box 0, due today', () => {
    for (const box of [1, 2, 3, 4]) expect(answer(st(box), 'dont-know', T)).toMatchObject({ box: 0, due: T });
  });
  it('updates last and reviews', () => {
    expect(answer(st(2, T, 7), 'know', T)).toMatchObject({ last: T, reviews: 8 });
  });
});

describe('isDue', () => {
  it('due yesterday or today is due; tomorrow is not; a new card is not', () => {
    expect(isDue(st(1, '2026-12-01'), T)).toBe(true);
    expect(isDue(st(1, T), T)).toBe(true);
    expect(isDue(st(1, '2026-12-03'), T)).toBe(false);
    expect(isDue(undefined, T)).toBe(false);
  });
});

const card = (id: string, topic: string): Card => ({ id, topic, question: `q ${id}`, answer: `a ${id}` });
const cards = [card('a/1', 'a'), card('a/2', 'a'), card('a/3', 'a'), card('b/1', 'b'), card('b/2', 'b')];
const progress: Progress = {
  version: 1,
  updatedAt: '2026-12-01T10:00:00.000Z',
  cards: {
    'a/1': st(1, '2026-12-02'),
    'a/2': st(2, '2026-11-28'),
    'b/1': st(3, '2026-12-10'),
    'old/removed': st(1, '2026-11-01'),
  },
};

describe('buildSession', () => {
  it('due cards oldest first, then new cards in file order', () => {
    expect(buildSession(cards, progress, 'all', T).map((c) => c.id)).toEqual(['a/2', 'a/1', 'a/3', 'b/2']);
  });
  it('filters by topic', () => {
    expect(buildSession(cards, progress, 'b', T).map((c) => c.id)).toEqual(['b/2']);
  });
  it('keeps file order for equal due dates', () => {
    const p: Progress = { ...progress, cards: { 'a/3': st(1, T), 'a/1': st(1, T) } };
    expect(buildSession(cards, p, 'a', T).map((c) => c.id)).toEqual(['a/1', 'a/3', 'a/2']);
  });
});

describe('countCards', () => {
  it('counts due and new; ignores progress of ids missing from cards.json', () => {
    expect(countCards(cards, progress, 'all', T)).toEqual({ due: 2, fresh: 2 });
    expect(countCards(cards, progress, 'a', T)).toEqual({ due: 2, fresh: 1 });
  });
});

describe('nextQueue', () => {
  it('«Не знаю» moves the card to the end; other buttons drop it', () => {
    const q = [card('x/1', 'x'), card('x/2', 'x')];
    expect(nextQueue(q, 'dont-know').map((c) => c.id)).toEqual(['x/2', 'x/1']);
    expect(nextQueue(q, 'know').map((c) => c.id)).toEqual(['x/2']);
    expect(nextQueue([], 'hard')).toEqual([]);
  });
});
