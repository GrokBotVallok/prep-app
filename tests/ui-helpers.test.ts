import { describe, expect, it } from 'vitest';
import { listenHash, parseRoute, reviewHash } from '../src/ui/router';
import { splitCode } from '../src/text';

describe('parseRoute', () => {
  it('parses review routes and falls back to topics', () => {
    expect(parseRoute('#/review/practice')).toEqual({ name: 'review', topic: 'practice' });
    expect(parseRoute('#/review/all')).toEqual({ name: 'review', topic: 'all' });
    expect(parseRoute('#/')).toEqual({ name: 'topics' });
    expect(parseRoute('')).toEqual({ name: 'topics' });
    expect(parseRoute('#/nonsense')).toEqual({ name: 'topics' });
    expect(reviewHash('spring')).toBe('#/review/spring');
  });
});

describe('splitCode', () => {
  it('plain text is one non-code part', () => {
    expect(splitCode('Просто ответ.\nВторая строка.')).toEqual([{ code: false, text: 'Просто ответ.\nВторая строка.' }]);
  });
  it('fenced blocks become code parts', () => {
    expect(splitCode('Пример:\n```java\nint x = 1;\n```\nИтог.')).toEqual([
      { code: false, text: 'Пример:' },
      { code: true, text: 'int x = 1;' },
      { code: false, text: 'Итог.' },
    ]);
  });
  it('accepts any fence info string: c++, c#, sql with spaces', () => {
    expect(splitCode('```c++\nint x;\n```')).toEqual([{ code: true, text: 'int x;' }]);
    expect(splitCode('А\n```c#\nvar y = 2;\n```')).toEqual([
      { code: false, text: 'А' },
      { code: true, text: 'var y = 2;' },
    ]);
    expect(splitCode('```sql title\nSELECT 1;\n```')).toEqual([{ code: true, text: 'SELECT 1;' }]);
  });
});

describe('parseRoute: listen mode', () => {
  it('parses #/listen/<topic> and #/listen as «all»', () => {
    expect(parseRoute('#/listen/all')).toEqual({ name: 'listen', topic: 'all' });
    expect(parseRoute('#/listen/practice')).toEqual({ name: 'listen', topic: 'practice' });
    expect(parseRoute('#/listen')).toEqual({ name: 'listen', topic: 'all' });
    expect(parseRoute('#/listen/')).toEqual({ name: 'topics' });
    expect(listenHash('spring')).toBe('#/listen/spring');
  });
});
