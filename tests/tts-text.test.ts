import { describe, expect, it } from 'vitest';
import { CODE_PLACEHOLDER, extractSpeakable, speechPhrases, splitPhrases } from '../src/tts-text';

describe('extractSpeakable', () => {
  it('replaces every code block with the placeholder phrase, in order', () => {
    const answer = 'Вступление.\n```java\nint x = 1;\n```\nСередина.\n```sql\nSELECT 1;\n```\nИтог.';
    expect(extractSpeakable(answer, 'answer-no-code')).toEqual([
      { kind: 'prose', text: 'Вступление.' },
      { kind: 'code-placeholder', text: CODE_PLACEHOLDER },
      { kind: 'prose', text: 'Середина.' },
      { kind: 'code-placeholder', text: CODE_PLACEHOLDER },
      { kind: 'prose', text: 'Итог.' },
    ]);
  });

  it('code text never reaches the speech', () => {
    const phrases = extractSpeakable('Текст.\n```java\nSecretCode();\n```', 'answer-no-code');
    expect(JSON.stringify(phrases)).not.toContain('SecretCode');
  });

  it('adjacent code blocks each get a placeholder', () => {
    const phrases = extractSpeakable('```java\na\n```\n```sql\nb\n```', 'answer-no-code');
    expect(phrases.map((p) => p.kind)).toEqual(['code-placeholder', 'code-placeholder']);
  });

  it('uses the same fence logic as splitCode (c++, c#, info strings)', () => {
    const phrases = extractSpeakable('А.\n```c++\nint x;\n```\nБ.\n```c#\nvar y;\n```', 'answer-no-code');
    expect(phrases.map((p) => p.text)).toEqual(['А.', CODE_PLACEHOLDER, 'Б.', CODE_PLACEHOLDER]);
  });

  it('does not say the language name of a fence', () => {
    const phrases = extractSpeakable('```java\nx\n```', 'answer-no-code');
    expect(phrases).toEqual([{ kind: 'code-placeholder', text: CODE_PLACEHOLDER }]);
  });

  it('scope short: only the «Коротко:» line without the prefix', () => {
    const answer = 'Коротко: главное в двух словах. Вторая фраза.\n\nПодробно: длинный текст.\n```java\nx\n```';
    expect(extractSpeakable(answer, 'short')).toEqual([
      { kind: 'prose', text: 'главное в двух словах. Вторая фраза.' },
    ]);
  });

  it('scope short without a «Коротко:» line gives nothing', () => {
    expect(extractSpeakable('Просто текст.', 'short')).toEqual([]);
  });

  it('empty answer gives no phrases', () => {
    expect(extractSpeakable('', 'answer-no-code')).toEqual([]);
  });
});

describe('splitPhrases', () => {
  const prose = (text: string) => [{ kind: 'prose' as const, text }];

  it('splits on sentence ends . ! ? …', () => {
    expect(splitPhrases(prose('Раз. Два! Три? Четыре… Пять.'))).toEqual(['Раз.', 'Два!', 'Три?', 'Четыре…', 'Пять.']);
  });

  it('treats line breaks as boundaries and drops empty pieces', () => {
    expect(splitPhrases(prose('Первая строка без точки\n\n\nВторая строка'))).toEqual([
      'Первая строка без точки',
      'Вторая строка',
    ]);
  });

  it('does not cut after т.д., т.е., т.п., др., см.', () => {
    expect(splitPhrases(prose('Это Kafka, Redis и т.д. работают. Вот т.е. пример, см. выше.'))).toEqual([
      'Это Kafka, Redis и т.д. работают.',
      'Вот т.е. пример, см. выше.',
    ]);
  });

  it('does not cut inside i++, decimals and versions', () => {
    expect(splitPhrases(prose('Операция i++ не атомарна. В Java 21 версия 3.5 уже есть. Ок.'))).toEqual([
      'Операция i++ не атомарна.',
      'В Java 21 версия 3.5 уже есть.',
      'Ок.',
    ]);
  });

  it('a numbered item «1)» starts a new phrase', () => {
    expect(splitPhrases(prose('Три проблемы: 1) атомарность 2) видимость 3) порядок'))).toEqual([
      'Три проблемы:',
      '1) атомарность',
      '2) видимость',
      '3) порядок',
    ]);
  });

  it('keeps the code placeholder as its own phrase', () => {
    expect(
      splitPhrases([
        { kind: 'prose', text: 'До кода.' },
        { kind: 'code-placeholder', text: CODE_PLACEHOLDER },
        { kind: 'prose', text: 'После кода.' },
      ]),
    ).toEqual(['До кода.', CODE_PLACEHOLDER, 'После кода.']);
  });

  it('a long sentence is cut at ; first, then comma, then space, never over 200', () => {
    const clause = 'слово '.repeat(12).trim(); // 71 chars
    const text = `${clause}; ${clause}; ${clause}; ${clause}.`;
    const out = splitPhrases(prose(text));
    expect(out.length).toBeGreaterThan(1);
    for (const p of out) expect(p.length).toBeLessThanOrEqual(200);
    expect(out.join(' ').replace(/\s+/g, ' ')).toBe(text);
    expect(out[0].endsWith(';')).toBe(true);
  });

  it('prefers a comma when there is no semicolon', () => {
    const part = 'очень длинный кусок текста без точки'.repeat(2); // 72 chars
    const text = `${part}, ${part}, ${part}, ${part}`;
    const out = splitPhrases(prose(text));
    expect(out.length).toBeGreaterThan(1);
    for (const p of out) expect(p.length).toBeLessThanOrEqual(200);
    expect(out[0].endsWith(',')).toBe(true);
  });

  it('falls back to spaces, and hard-cuts a word longer than the limit', () => {
    const words = Array.from({ length: 80 }, (_, i) => `слово${i}`).join(' ');
    for (const p of splitPhrases(prose(words))) expect(p.length).toBeLessThanOrEqual(200);
    const longWord = 'x'.repeat(450);
    const out = splitPhrases(prose(longWord));
    expect(out.map((p) => p.length)).toEqual([200, 200, 50]);
  });

  it('respects a custom maxLen', () => {
    const out = splitPhrases(prose('один два три четыре пять шесть'), 12);
    for (const p of out) expect(p.length).toBeLessThanOrEqual(12);
    expect(out.join(' ')).toBe('один два три четыре пять шесть');
  });
});

describe('speechPhrases', () => {
  it('full pipeline: answer → phrases ≤ 200, code replaced', () => {
    const answer = `Коротко: суть.\n\n${'Длинное предложение с запятыми, ещё запятыми, и ещё одной, '.repeat(6)}конец.\n\`\`\`java\nint x;\n\`\`\`\nИтог.`;
    const out = speechPhrases(answer);
    expect(out[0]).toBe('Коротко: суть.');
    expect(out).toContain(CODE_PLACEHOLDER);
    expect(out.every((p) => p.length <= 200 && p.length > 0)).toBe(true);
    expect(out.join(' ')).not.toContain('int x');
  });
});

describe('splitPhrases: list markers and ellipsis', () => {
  const prose = (text: string) => [{ kind: 'prose' as const, text }];
  it('strips a leading «- » from list items', () => {
    expect(splitPhrases(prose('Плюсы:\n- быстро\n- просто. Ещё.\n-не пункт'))).toEqual([
      'Плюсы:',
      'быстро',
      'просто.',
      'Ещё.',
      '-не пункт',
    ]);
  });
  it('does not split on a spaced … inside code-like prose (SELECT …)', () => {
    expect(splitPhrases(prose('Запрос SELECT … FROM t работает. Дальше.'))).toEqual([
      'Запрос SELECT … FROM t работает.',
      'Дальше.',
    ]);
  });
  it('still splits after an attached … that ends a sentence', () => {
    expect(splitPhrases(prose('Ну и так далее… Следующая мысль.'))).toEqual(['Ну и так далее…', 'Следующая мысль.']);
  });
});

describe('speechPhrases on the real deck', () => {
  it('every card gives non-empty phrases of at most 200 characters, with no code in them', async () => {
    const { default: deck } = await import('../src/data/cards.json');
    for (const card of deck.cards) {
      const out = speechPhrases(card.answer);
      expect(out.length, card.id).toBeGreaterThan(0);
      expect(out[0].startsWith('Коротко:'), card.id).toBe(true);
      for (const p of out) {
        expect(p.length, `${card.id}: ${p}`).toBeLessThanOrEqual(200);
        expect(p.length).toBeGreaterThan(0);
      }
      const fences = (card.answer.match(/^```/gm) ?? []).length / 2;
      expect(out.filter((p) => p === CODE_PLACEHOLDER).length, card.id).toBe(fences);
    }
  });
});
