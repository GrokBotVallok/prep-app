import { splitCode } from './text';

export type SpeakScope = 'short' | 'answer-no-code';

export interface Phrase {
  text: string;
  kind: 'prose' | 'code-placeholder';
}

export const CODE_PLACEHOLDER = 'Пример кода, смотрите на экране.';
export const MAX_PHRASE_LEN = 200;

/** Answer → speakable pieces: prose as is, every code block replaced by one placeholder phrase. */
export function extractSpeakable(answer: string, scope: SpeakScope): Phrase[] {
  if (scope === 'short') {
    for (const part of splitCode(answer)) {
      if (part.code) continue;
      const line = part.text.split('\n').find((l) => l.startsWith('Коротко:'));
      if (line !== undefined) {
        const text = line.slice('Коротко:'.length).trim();
        return text === '' ? [] : [{ kind: 'prose', text }];
      }
    }
    return [];
  }
  return splitCode(answer).map((part): Phrase =>
    part.code ? { kind: 'code-placeholder', text: CODE_PLACEHOLDER } : { kind: 'prose', text: part.text });
}

const ABBREVIATIONS = new Set(['т.д', 'т.п', 'т.е', 'т.к', 'др', 'см', 'напр', 'пр', 'рис', 'ср']);

function endsWithAbbreviation(chunk: string): boolean {
  const last = chunk.split(/\s+/).pop() ?? '';
  return ABBREVIATIONS.has(last.replace(/\.$/, '').toLowerCase());
}

/** Splits one line into sentences on . ! ? (and an attached …) followed by a space, except after abbreviations. A spaced « …» (SELECT …) is not a boundary. */
function splitSentences(line: string): string[] {
  const out: string[] = [];
  let current = '';
  for (const piece of line.split(/(?<=[.!?]|\S…)\s+/)) {
    current = current === '' ? piece : `${current} ${piece}`;
    if (!(current.endsWith('.') && endsWithAbbreviation(current))) {
      out.push(current);
      current = '';
    }
  }
  if (current !== '') out.push(current);
  return out;
}

const DELIMITERS = [/(?<=;)\s+/, /(?<=,)\s+/, /\s+/];

/** Cuts text longer than maxLen at ';', then ',', then spaces, then hard; packs neighbours back up to maxLen. */
function splitLong(text: string, maxLen: number, level = 0): string[] {
  if (text.length <= maxLen) return [text];
  if (level >= DELIMITERS.length) {
    const out: string[] = [];
    for (let i = 0; i < text.length; i += maxLen) out.push(text.slice(i, i + maxLen));
    return out;
  }
  const segments = text.split(DELIMITERS[level]).flatMap((s) => splitLong(s, maxLen, level + 1));
  const packed: string[] = [];
  for (const seg of segments) {
    const last = packed[packed.length - 1];
    if (last !== undefined && last.length + 1 + seg.length <= maxLen) packed[packed.length - 1] = `${last} ${seg}`;
    else packed.push(seg);
  }
  return packed;
}

/** Pieces → phrases of at most maxLen characters, preferably on sentence boundaries. */
export function splitPhrases(phrases: Phrase[], maxLen: number = MAX_PHRASE_LEN): string[] {
  const out: string[] = [];
  for (const phrase of phrases) {
    if (phrase.kind === 'code-placeholder') {
      out.push(phrase.text);
      continue;
    }
    for (const rawLine of phrase.text.split('\n')) {
      const line = rawLine.replace(/\s+/g, ' ').trim().replace(/^-\s+/, '');
      if (line === '') continue;
      for (const item of line.split(/(?<=\S)\s+(?=\d+\)\s)/)) {
        for (const sentence of splitSentences(item)) out.push(...splitLong(sentence.trim(), maxLen));
      }
    }
  }
  return out.filter((p) => p !== '');
}

/** What the card answer sounds like: full answer without code (stage A has no scope switch). */
export function speechPhrases(answer: string, scope: SpeakScope = 'answer-no-code'): string[] {
  return splitPhrases(extractSpeakable(answer, scope));
}
