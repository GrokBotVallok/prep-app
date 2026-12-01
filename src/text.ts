export interface TextPart {
  code: boolean;
  text: string;
}

/** Splits answer text on ``` fences (any info string: java, c++, c#, …): odd parts are code, shown monospaced. */
export function splitCode(text: string): TextPart[] {
  return text
    .split(/^```[^\n]*\n?/m)
    .map((part, i) => ({ code: i % 2 === 1, text: part.replace(/\n$/, '') }))
    .filter((p) => p.text !== '');
}
