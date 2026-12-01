import { describe, expect, it } from 'vitest';
import { validateCards } from '../src/cards';
import realFile from '../src/data/cards.json';

const topics = [{ id: 'practice', title: 'Практические задачи' }];
const good = { id: 'practice/atomic-vs-sync', topic: 'practice', question: 'Q?', answer: 'A.' };

describe('validateCards', () => {
  it('accepts a correct file', () => {
    expect(validateCards({ version: 1, topics, cards: [good] }).cards).toHaveLength(1);
  });
  it('rejects a duplicate id, naming it', () => {
    expect(() => validateCards({ version: 1, topics, cards: [good, good] })).toThrow('Дубль id: practice/atomic-vs-sync');
  });
  it('rejects an unknown topic', () => {
    const c = { ...good, id: 'spring/self-call', topic: 'spring' };
    expect(() => validateCards({ version: 1, topics, cards: [c] })).toThrow('неизвестная тема spring');
  });
  it('rejects an empty question or answer', () => {
    expect(() => validateCards({ version: 1, topics, cards: [{ ...good, question: ' ' }] })).toThrow('пустое поле question');
    expect(() => validateCards({ version: 1, topics, cards: [{ ...good, answer: '' }] })).toThrow('пустое поле answer');
  });
  it('rejects an id that is not <topic>/<slug>', () => {
    expect(() => validateCards({ version: 1, topics, cards: [{ ...good, id: 'practice/Bad Slug' }] })).toThrow('id должен быть');
  });
  it('rejects a wrong version', () => {
    expect(() => validateCards({ version: 2, topics, cards: [] })).toThrow('неизвестная версия 2');
  });
});

describe('src/data/cards.json', () => {
  it('the real file is valid and every topic has at least one card', () => {
    const file = validateCards(realFile);
    for (const t of file.topics) expect(file.cards.some((c) => c.topic === t.id), t.id).toBe(true);
  });
});
