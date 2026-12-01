import { isValidDate } from './dates';
import { answer } from './leitner';
import type { Button, Progress } from './types';

export const STORAGE_KEY = 'prep-app.progress';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type ParseResult = { ok: true; progress: Progress } | { ok: false; error: string };

export function emptyProgress(now: Date): Progress {
  return { version: 1, updatedAt: now.toISOString(), cards: {} };
}

/** Returns null if valid, otherwise a human-readable reason (Russian, shown to the user). */
export function validateProgress(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return 'Файл не является объектом JSON';
  const v = value as Record<string, unknown>;
  if (v.version !== 1) return `Неизвестная версия: ${String(v.version)}`;
  if (typeof v.updatedAt !== 'string') return 'Нет поля updatedAt';
  if (typeof v.cards !== 'object' || v.cards === null || Array.isArray(v.cards)) return 'Нет поля cards';
  for (const [id, raw] of Object.entries(v.cards as Record<string, unknown>)) {
    const s = raw as Record<string, unknown>;
    if (typeof s !== 'object' || s === null) return `Карточка ${id}: не объект`;
    if (!Number.isInteger(s.box) || (s.box as number) < 0 || (s.box as number) > 4) return `Карточка ${id}: box должен быть 0–4`;
    if (typeof s.due !== 'string' || !isValidDate(s.due)) return `Карточка ${id}: неверная дата due`;
    if (typeof s.last !== 'string' || !isValidDate(s.last)) return `Карточка ${id}: неверная дата last`;
    if (!Number.isInteger(s.reviews) || (s.reviews as number) < 0) return `Карточка ${id}: reviews должен быть целым ≥ 0`;
  }
  return null;
}

export function parseProgress(text: string): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Это не JSON' };
  }
  const error = validateProgress(value);
  return error === null ? { ok: true, progress: value as Progress } : { ok: false, error };
}

export type LoadResult = { ok: true; progress: Progress } | { ok: false; raw: string; error: string };

/** Missing key = empty progress. Corrupted value is returned raw and never overwritten here. */
export function loadProgress(storage: KeyValueStore, now: Date): LoadResult {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return { ok: true, progress: emptyProgress(now) };
  const parsed = parseProgress(raw);
  return parsed.ok ? parsed : { ok: false, raw, error: parsed.error };
}

/** Returns false if storage is unavailable or full; the caller shows «Прогресс не сохраняется». */
export function saveProgress(storage: KeyValueStore, progress: Progress): boolean {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}

export function recordAnswer(progress: Progress, cardId: string, button: Button, today: string, now: Date): Progress {
  return {
    version: 1,
    updatedAt: now.toISOString(),
    cards: { ...progress.cards, [cardId]: answer(progress.cards[cardId], button, today) },
  };
}

export function serializeProgress(progress: Progress): string {
  return JSON.stringify(progress, null, 2);
}

export function exportFileName(today: string): string {
  return `prep-progress-${today}.json`;
}
