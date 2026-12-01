import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTtsEngine, pickVoice, type TtsEngine, type TtsSnapshot } from '../src/tts';
import { MockSynth, MockUtterance, voice } from './helpers/mock-speech';

let synth: MockSynth;

function make(over: { noSynth?: boolean } = {}): TtsEngine {
  return createTtsEngine({
    synth: over.noSynth ? undefined : (synth as never),
    Utterance: MockUtterance as never,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  synth = new MockSynth();
  synth.voices = [voice('ru-RU')];
});
afterEach(() => vi.useRealTimers());

describe('without speechSynthesis', () => {
  it('reports unsupported and every call is a harmless no-op', () => {
    const e = make({ noSynth: true });
    expect(e.status()).toBe('unsupported');
    expect(e.voiceStatus()).toBe('unsupported');
    expect(() => { e.speak(['a']); e.pause(); e.resume(); e.stop(); }).not.toThrow();
    expect(e.status()).toBe('unsupported');
  });
});

describe('voices (Chrome: getVoices is async)', () => {
  it('empty first getVoices, then voiceschanged delivers the list', async () => {
    synth.voices = [];
    const e = make();
    expect(e.voiceStatus()).toBe('loading');
    synth.setVoices([voice('en-US'), voice('ru-RU')]);
    expect(await e.loadVoices()).toHaveLength(2);
    expect(e.voiceStatus()).toBe('ru');
  });

  it('no event at all: after 3 s settles on «none» with an empty list', async () => {
    synth.voices = [];
    const e = make();
    const done = e.loadVoices();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await done).toEqual([]);
    expect(e.voiceStatus()).toBe('none');
  });

  it('a list that arrives after the timeout still updates the status', async () => {
    synth.voices = [];
    const e = make();
    await vi.advanceTimersByTimeAsync(3000);
    expect(e.voiceStatus()).toBe('none');
    synth.setVoices([voice('ru-RU')]);
    expect(e.voiceStatus()).toBe('ru');
  });

  it('voices without any Russian one → «no-ru»', async () => {
    synth.voices = [voice('en-US')];
    const e = make();
    await e.loadVoices();
    expect(e.voiceStatus()).toBe('no-ru');
  });
});

describe('pickVoice', () => {
  it('picks ru-RU out of a mixed list', () => {
    expect(pickVoice([voice('en-US'), voice('de-DE'), voice('ru-RU')])?.lang).toBe('ru-RU');
  });
  it('normalizes ru_RU (Android style)', () => {
    expect(pickVoice([voice('en_US'), voice('ru_RU')])?.lang).toBe('ru_RU');
  });
  it('prefers a local ru voice over a network one', () => {
    const net = voice('ru-RU', { localService: false, voiceURI: 'net' });
    const local = voice('ru-RU', { voiceURI: 'local' });
    expect(pickVoice([net, local])?.voiceURI).toBe('local');
    expect(pickVoice([net])?.voiceURI).toBe('net');
  });
  it('matches the language code exactly: ru, ru-RU, but not rue-UA', () => {
    expect(pickVoice([voice('ru')])?.lang).toBe('ru');
    expect(pickVoice([voice('rue-UA')])).toBeNull();
  });
  it('no Russian voice → null', () => {
    expect(pickVoice([voice('en-US')])).toBeNull();
  });
});

describe('speak and the queue', () => {
  it('the first speak() happens synchronously inside the call (no await before it)', async () => {
    const e = make();
    e.speak(['Первая.', 'Вторая.']);
    expect(synth.spoken).toHaveLength(1); // no awaiting, no timers advanced
    expect(synth.last.text).toBe('Первая.');
    expect(e.status()).toBe('speaking');
  });

  it('sets ru-RU, the automatically chosen voice and rate 1 on the utterance', async () => {
    synth.voices = [voice('en-US'), voice('ru-RU', { voiceURI: 'ru1' })];
    const e = make();
    await e.loadVoices();
    e.speak(['Привет.']);
    expect(synth.last.lang).toBe('ru-RU');
    expect(synth.last.voice?.voiceURI).toBe('ru1');
    expect(synth.last.rate).toBe(1);
  });

  it('works before voices are loaded: lang ru-RU and no explicit voice', () => {
    synth.voices = [];
    const e = make();
    e.speak(['Привет.']);
    expect(synth.last.lang).toBe('ru-RU');
    expect(synth.last.voice).toBeNull();
  });

  it('three phrases: each next one starts on the onend of the previous', () => {
    const e = make();
    e.speak(['Раз.', 'Два.', 'Три.']);
    expect(synth.spoken.map((u) => u.text)).toEqual(['Раз.']);
    synth.end();
    expect(synth.spoken.map((u) => u.text)).toEqual(['Раз.', 'Два.']);
    expect(e.index()).toBe(1);
    vi.advanceTimersByTime(5000); // long enough for a real phrase
    synth.end();
    expect(synth.spoken.map((u) => u.text)).toEqual(['Раз.', 'Два.', 'Три.']);
    synth.end();
    expect(e.status()).toBe('finished');
    expect(synth.spoken).toHaveLength(3);
  });

  it('empty phrase list finishes at once and speaks nothing', () => {
    const e = make();
    e.speak([]);
    expect(e.status()).toBe('finished');
    expect(synth.spoken).toHaveLength(0);
  });

  it('subscribe gets snapshots with status, index and total; unsubscribe stops them', () => {
    const e = make();
    const seen: TtsSnapshot[] = [];
    const off = e.subscribe((s) => seen.push(s));
    e.speak(['a.', 'b.']);
    expect(seen.at(-1)).toMatchObject({ status: 'speaking', index: 0, total: 2 });
    off();
    const n = seen.length;
    e.stop();
    expect(seen).toHaveLength(n);
  });

  it('speak() over a running speech: cancel first, new speech starts after ~50 ms', () => {
    const e = make();
    e.speak(['Старая.']);
    const old = synth.last;
    e.speak(['Новая.']);
    expect(synth.calls).toEqual(['speak', 'cancel']);
    expect(synth.spoken).toHaveLength(1);
    vi.advanceTimersByTime(50);
    expect(synth.last.text).toBe('Новая.');
    old.onend?.(); // late event of the cancelled utterance is ignored
    expect(synth.spoken).toHaveLength(2);
    expect(e.index()).toBe(0);
  });
});

describe('stop', () => {
  it('cancels, resets the index to 0 and goes idle; late events of the old utterance do nothing', () => {
    const e = make();
    e.speak(['a.', 'b.', 'c.']);
    synth.end();
    expect(e.index()).toBe(1);
    const current = synth.last;
    e.stop();
    expect(synth.calls.at(-1)).toBe('cancel');
    expect(e.status()).toBe('idle');
    expect(e.index()).toBe(0);
    current.onend?.();
    current.onerror?.({ error: 'canceled' });
    expect(synth.spoken).toHaveLength(2);
    expect(e.status()).toBe('idle');
  });

  it('stop during the 50 ms delay cancels the pending start', () => {
    const e = make();
    e.speak(['a.']);
    e.speak(['b.']);
    e.stop();
    vi.advanceTimersByTime(100);
    expect(synth.spoken).toHaveLength(1);
    expect(e.status()).toBe('idle');
  });
});

describe('errors and interruptions', () => {
  it('canceled / interrupted errors are swallowed', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    synth.fail('canceled');
    synth.fail('interrupted');
    expect(e.status()).toBe('speaking');
  });

  it('a real error (network, not-allowed) → interrupted, index kept, error code exposed', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    synth.fail('network');
    expect(e.status()).toBe('interrupted');
    expect(e.snapshot().error).toBe('network');
    expect(e.index()).toBe(0);
  });

  it('resume() after an interruption restarts the same phrase, synchronously', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    synth.end();
    synth.fail('not-allowed');
    expect(e.status()).toBe('interrupted');
    expect(e.index()).toBe(1);
    e.resume();
    expect(synth.last.text).toBe('b.');
    expect(e.status()).toBe('speaking');
    expect(e.snapshot().error).toBeUndefined();
  });

  it('an «end» that comes instantly for a long phrase is an unexpected end → interrupted', () => {
    const e = make();
    e.speak(['Это длинная фраза, которую нельзя проговорить за ноль секунд.', 'Вторая.']);
    synth.end(); // no time has passed
    expect(e.status()).toBe('interrupted');
    expect(e.index()).toBe(0);
  });

  it('no end and no error for far too long (Chrome ~15 s bug) → interrupted via watchdog', () => {
    const e = make();
    e.speak(['Короткая фраза.', 'Вторая.']);
    vi.advanceTimersByTime(60_000);
    expect(e.status()).toBe('interrupted');
    expect(synth.calls.at(-1)).toBe('cancel');
    e.resume();
    expect(synth.last.text).toBe('Короткая фраза.');
  });

  it('a phrase that ends in time does not trip the watchdog', () => {
    const e = make();
    e.speak(['Фраза.', 'Вторая.']);
    vi.advanceTimersByTime(3000);
    synth.end();
    vi.advanceTimersByTime(3000);
    expect(e.status()).toBe('speaking');
    expect(e.index()).toBe(1);
  });

  it('verifyAlive after the page comes back: speaking but the engine is silent → interrupted', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    synth.speaking = false; // the OS killed the speech while the screen was off
    e.verifyAlive();
    expect(e.status()).toBe('interrupted');
  });

  it('verifyAlive leaves a healthy speech and an idle engine alone', () => {
    const e = make();
    e.verifyAlive();
    expect(e.status()).toBe('idle');
    e.speak(['a.']);
    e.verifyAlive();
    expect(e.status()).toBe('speaking');
  });
});

describe('pause is emulated everywhere (cancel + remembered phrase)', () => {
  it('pause = cancel() + remember the phrase, speechSynthesis.pause() is never called', () => {
    const e = make();
    e.speak(['a.', 'b.', 'c.']);
    synth.end();
    e.pause();
    expect(synth.calls).toEqual(['speak', 'speak', 'cancel']);
    expect(e.status()).toBe('paused');
    expect(e.index()).toBe(1);
  });

  it('resume speaks the remembered phrase again, synchronously, then the queue goes on', () => {
    const e = make();
    e.speak(['a.', 'b.', 'c.']);
    synth.end();
    e.pause();
    e.resume();
    expect(synth.spoken.map((u) => u.text)).toEqual(['a.', 'b.', 'b.']);
    expect(e.status()).toBe('speaking');
    expect(synth.calls).not.toContain('pause');
    expect(synth.calls).not.toContain('resume');
    vi.advanceTimersByTime(3000);
    synth.end();
    expect(synth.last.text).toBe('c.');
  });

  it('events of the cancelled utterance after pause do not move the queue', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    const cancelled = synth.last;
    e.pause();
    cancelled.onend?.();
    cancelled.onerror?.({ error: 'canceled' });
    expect(e.status()).toBe('paused');
    expect(e.index()).toBe(0);
    expect(synth.spoken).toHaveLength(1);
  });

  it('pause when not speaking does nothing', () => {
    const e = make();
    e.pause();
    expect(e.status()).toBe('idle');
    expect(synth.calls).toEqual([]);
  });

  it('stop while paused resets to the start', () => {
    const e = make();
    e.speak(['a.', 'b.']);
    synth.end();
    e.pause();
    e.stop();
    expect(e.status()).toBe('idle');
    expect(e.index()).toBe(0);
  });
});

describe('pause edge cases', () => {
  it('pause inside the 50 ms window after a cancel does not hang: resume speaks the new first phrase', () => {
    const e = make();
    e.speak(['Старая.']);
    e.speak(['Новая.']); // cancel + delayed start
    e.pause();
    expect(e.status()).toBe('paused');
    vi.advanceTimersByTime(200);
    expect(synth.spoken).toHaveLength(1); // the delayed start was cancelled
    e.resume();
    expect(synth.last.text).toBe('Новая.');
    expect(e.status()).toBe('speaking');
  });

  it('resume after a long pause is not an unexpected end: the phrase is timed from the resume', () => {
    const e = make();
    e.speak(['Это длинная фраза, которая звучит заметное время.', 'Вторая.']);
    vi.advanceTimersByTime(2000);
    e.pause();
    vi.advanceTimersByTime(60_000);
    e.resume();
    vi.advanceTimersByTime(3000);
    synth.end();
    expect(e.status()).toBe('speaking');
    expect(e.index()).toBe(1);
  });

  it('speechSynthesis.pause() and resume() are never called, whatever the sequence', () => {
    const e = make();
    e.speak(['a.', 'b.', 'c.']);
    e.pause();
    e.resume();
    synth.end();
    e.pause();
    e.stop();
    expect(synth.calls).not.toContain('pause');
    expect(synth.calls).not.toContain('resume');
  });
});
