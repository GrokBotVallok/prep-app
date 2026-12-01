import type { Card, CardsFile } from './types';

const SLUG_RE = /^[a-z0-9-]{3,40}$/;

/** Throws Error with a message naming the first problematic id. */
export function validateCards(value: unknown): CardsFile {
  if (typeof value !== 'object' || value === null) throw new Error('cards.json: не объект');
  const v = value as Record<string, unknown>;
  if (v.version !== 1) throw new Error(`cards.json: неизвестная версия ${String(v.version)}`);
  if (!Array.isArray(v.topics) || !Array.isArray(v.cards)) throw new Error('cards.json: нет topics или cards');
  const topicIds = new Set<string>();
  for (const t of v.topics as Record<string, unknown>[]) {
    if (typeof t.id !== 'string' || typeof t.title !== 'string') throw new Error('cards.json: тема без id или title');
    topicIds.add(t.id);
  }
  const seen = new Set<string>();
  for (const c of v.cards as Record<string, unknown>[]) {
    const id = typeof c.id === 'string' ? c.id : '(без id)';
    if (seen.has(id)) throw new Error(`Дубль id: ${id}`);
    seen.add(id);
    for (const f of ['id', 'topic', 'question', 'answer'] as const) {
      if (typeof c[f] !== 'string' || (c[f] as string).trim() === '') throw new Error(`Карточка ${id}: пустое поле ${f}`);
    }
    const [topic, slug, extra] = id.split('/');
    if (extra !== undefined || slug === undefined || topic !== c.topic || !SLUG_RE.test(slug)) {
      throw new Error(`Карточка ${id}: id должен быть <topic>/<slug>, slug [a-z0-9-]{3,40}`);
    }
    if (!topicIds.has(c.topic as string)) throw new Error(`Карточка ${id}: неизвестная тема ${String(c.topic)}`);
  }
  return value as CardsFile;
}

export function topicTitle(file: CardsFile, topicId: string): string {
  return file.topics.find((t) => t.id === topicId)?.title ?? 'Все темы';
}

export type { Card };
