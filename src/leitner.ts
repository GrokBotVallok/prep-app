import { addDays } from './dates';
import type { Button, Card, CardState, Progress } from './types';

export const INTERVALS = [0, 1, 3, 7, 21] as const;
export const MAX_BOX = INTERVALS.length - 1;

export function answer(state: CardState | undefined, button: Button, today: string): CardState {
  const box = state?.box ?? 0;
  let newBox: number;
  if (button === 'dont-know') newBox = 0;
  else if (button === 'hard') newBox = Math.max(1, box);
  else newBox = Math.min(MAX_BOX, box + 1);
  const due = newBox === 0 ? today : addDays(today, INTERVALS[newBox]);
  return { box: newBox, due, last: today, reviews: (state?.reviews ?? 0) + 1 };
}

export function isDue(state: CardState | undefined, today: string): boolean {
  return state !== undefined && state.due <= today;
}

function inTopic(cards: Card[], topic: string | 'all'): Card[] {
  return topic === 'all' ? cards : cards.filter((c) => c.topic === topic);
}

export function buildSession(cards: Card[], progress: Progress, topic: string | 'all', today: string): Card[] {
  const scoped = inTopic(cards, topic);
  const due = scoped
    .filter((c) => isDue(progress.cards[c.id], today))
    .sort((a, b) => {
      const da = progress.cards[a.id].due;
      const db = progress.cards[b.id].due;
      return da < db ? -1 : da > db ? 1 : 0;
    });
  const fresh = scoped.filter((c) => progress.cards[c.id] === undefined);
  return [...due, ...fresh];
}

export function countCards(
  cards: Card[],
  progress: Progress,
  topic: string | 'all',
  today: string,
): { due: number; fresh: number } {
  const scoped = inTopic(cards, topic);
  return {
    due: scoped.filter((c) => isDue(progress.cards[c.id], today)).length,
    fresh: scoped.filter((c) => progress.cards[c.id] === undefined).length,
  };
}

/** Removes the current card; after «Не знаю» it goes to the end of this session. */
export function nextQueue(queue: Card[], button: Button): Card[] {
  const [head, ...rest] = queue;
  if (head === undefined) return [];
  return button === 'dont-know' ? [...rest, head] : rest;
}
