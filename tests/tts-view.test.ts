import { describe, expect, it } from 'vitest';
import { errorNotice, primaryControl, voiceNotice } from '../src/tts-view';
import type { TtsStatus } from '../src/tts';

describe('primaryControl', () => {
  it.each<[TtsStatus, string, string]>([
    ['idle', 'Слушать', 'speak'],
    ['finished', 'Слушать', 'speak'],
    ['speaking', 'Пауза', 'pause'],
    ['paused', 'Продолжить', 'resume'],
    ['interrupted', 'Продолжить', 'resume'],
  ])('%s → «%s»', (status, label, action) => {
    expect(primaryControl(status)).toEqual({ label, action });
  });

  it('unsupported has no control', () => {
    expect(primaryControl('unsupported')).toBeNull();
  });
});

describe('voiceNotice (fallbacks)', () => {
  it('no API: a muted one-liner', () => {
    expect(voiceNotice('unsupported')).toBe('Озвучка в этом браузере недоступна');
  });
  it('no voices at all: how to install the Google TTS Russian pack', () => {
    const t = voiceNotice('none');
    expect(t).toContain('Голос не найден');
    expect(t).toContain('Синтез речи Google');
    expect(t).toContain('Русский');
  });
  it('no Russian voice: warns and gives the same instruction', () => {
    const t = voiceNotice('no-ru');
    expect(t).toContain('Русского голоса нет');
    expect(t).toContain('Синтез речи Google');
  });
  it('fine or still loading: nothing to say', () => {
    expect(voiceNotice('ru')).toBeNull();
    expect(voiceNotice('loading')).toBeNull();
  });
});

describe('errorNotice', () => {
  it('nothing without an interruption', () => {
    expect(errorNotice('speaking', undefined)).toBeNull();
  });
  it('interrupted: says reading stopped and points at «Продолжить»', () => {
    expect(errorNotice('interrupted', 'timeout')).toContain('Продолжить');
  });
  it('network error adds the offline-voice hint', () => {
    expect(errorNotice('interrupted', 'network')).toContain('авиарежиме');
  });
});

describe('errorNotice: «voice does not answer» failures show the install hint', () => {
  it.each(['ended-too-early', 'language-unavailable', 'synthesis-failed', 'synthesis-unavailable'])('%s', (code) => {
    const t = errorNotice('interrupted', code) ?? '';
    expect(t).toContain('русский голос не отвечает');
    expect(t).toContain('Синтез речи Google');
    expect(t).toContain('Продолжить');
  });
  it('other errors do not claim the voice is missing', () => {
    expect(errorNotice('interrupted', 'timeout')).not.toContain('русский голос не отвечает');
    expect(errorNotice('interrupted', 'not-allowed')).not.toContain('Синтез речи Google');
  });
});
