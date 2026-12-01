export type TtsStatus = 'unsupported' | 'idle' | 'speaking' | 'paused' | 'interrupted' | 'finished';
export type VoiceStatus = 'unsupported' | 'loading' | 'ru' | 'no-ru' | 'none';

export interface TtsSnapshot {
  status: TtsStatus;
  index: number;
  total: number;
  voice: VoiceStatus;
  /** Error code of the last interruption (network, not-allowed, …), if any. */
  error?: string;
}

export interface TtsEngine {
  status(): TtsStatus;
  voiceStatus(): VoiceStatus;
  index(): number;
  snapshot(): TtsSnapshot;
  loadVoices(): Promise<SpeechSynthesisVoice[]>;
  /** Must be called synchronously from a click/tap handler. */
  speak(phrases: string[]): void;
  pause(): void;
  /** From a click/tap: after an emulated pause or an interruption it speaks again. */
  resume(): void;
  stop(): void;
  /** After the page becomes visible again: speech the OS killed becomes «interrupted». */
  verifyAlive(): void;
  subscribe(listener: (s: TtsSnapshot) => void): () => void;
}

/** Only the parts of speechSynthesis the engine uses (the tests pass a double). */
export interface SynthLike {
  speaking: boolean;
  getVoices(): SpeechSynthesisVoice[];
  addEventListener(type: 'voiceschanged', fn: () => void): void;
  speak(u: SpeechSynthesisUtterance): void;
  cancel(): void;
}

export interface TtsDeps {
  synth: SynthLike | undefined;
  Utterance: new (text: string) => SpeechSynthesisUtterance;
}

const RATE = 1;
const VOICES_TIMEOUT_MS = 3000;
const AFTER_CANCEL_DELAY_MS = 50;
const WATCHDOG_BASE_MS = 5000;
const WATCHDOG_MS_PER_CHAR = 120;
const SHORT_PHRASE = 20;
const MIN_MS_PER_CHAR = 10;
const MIN_MS_CAP = 500;

const normLang = (lang: string) => lang.replace('_', '-').toLowerCase();
const isRu = (v: SpeechSynthesisVoice) => /^ru(-|$)/.test(normLang(v.lang));

/** Local ru voice → any ru voice → null (the engine then relies on lang ru-RU). */
export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const ru = voices.filter(isRu);
  return ru.find((v) => v.localService) ?? ru[0] ?? null;
}

export function createTtsEngine(deps: TtsDeps): TtsEngine {
  const { synth, Utterance } = deps;
  const listeners = new Set<(s: TtsSnapshot) => void>();

  let status: TtsStatus = synth ? 'idle' : 'unsupported';
  let phrases: string[] = [];
  let idx = 0;
  let error: string | undefined;
  let generation = 0; // bumped on every cancel/stop: events of older utterances are stale
  let current: SpeechSynthesisUtterance | undefined; // strong reference: Chrome may GC a speaking utterance
  let startedAt = 0;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let startTimer: ReturnType<typeof setTimeout> | undefined;

  let voices: SpeechSynthesisVoice[] = [];
  let voicesLoaded = false;
  let voicesPromise: Promise<SpeechSynthesisVoice[]> | undefined;

  const voiceStatus = (): VoiceStatus => {
    if (!synth) return 'unsupported';
    if (!voicesLoaded) return 'loading';
    if (voices.length === 0) return 'none';
    return voices.some(isRu) ? 'ru' : 'no-ru';
  };
  const snapshot = (): TtsSnapshot => ({ status, index: idx, total: phrases.length, voice: voiceStatus(), ...(error ? { error } : {}) });
  const emit = () => {
    const s = snapshot();
    for (const l of [...listeners]) l(s);
  };
  const set = (next: TtsStatus) => {
    status = next;
    emit();
  };
  const clearTimers = () => {
    clearTimeout(watchdog);
    clearTimeout(startTimer);
    watchdog = undefined;
    startTimer = undefined;
  };

  function loadVoices(): Promise<SpeechSynthesisVoice[]> {
    if (!synth) return Promise.resolve([]);
    if (voicesPromise) return voicesPromise;
    const api = synth;
    voicesPromise = new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const refresh = () => {
        voices = api.getVoices();
        if (voices.length > 0) {
          voicesLoaded = true;
          clearTimeout(timer);
          resolve(voices);
        }
      };
      api.addEventListener('voiceschanged', () => {
        refresh();
        emit();
      });
      refresh();
      if (!voicesLoaded) {
        timer = setTimeout(() => {
          voicesLoaded = true;
          resolve(voices);
          emit();
        }, VOICES_TIMEOUT_MS);
      }
    });
    return voicesPromise;
  }
  void loadVoices();

  const interrupt = (code?: string) => {
    clearTimers();
    generation++;
    synth?.cancel();
    error = code;
    set('interrupted');
  };

  function speakFrom(index: number): void {
    if (!synth) return;
    idx = index;
    const text = phrases[index];
    const u = new Utterance(text);
    const picked = pickVoice(voices);
    if (picked) u.voice = picked;
    u.lang = picked ? picked.lang.replace('_', '-') : 'ru-RU';
    u.rate = RATE;
    const mine = generation;
    u.onend = () => {
      if (mine !== generation) return;
      clearTimeout(watchdog);
      const elapsed = Date.now() - startedAt;
      if (text.length >= SHORT_PHRASE && elapsed < Math.min(text.length * MIN_MS_PER_CHAR, MIN_MS_CAP)) {
        interrupt('ended-too-early');
        return;
      }
      if (index + 1 < phrases.length) {
        speakFrom(index + 1);
      } else {
        idx = phrases.length;
        set('finished');
      }
    };
    u.onerror = (e) => {
      if (mine !== generation) return;
      if (e.error === 'canceled' || e.error === 'interrupted') return;
      interrupt(e.error);
    };
    current = u;
    startedAt = Date.now();
    error = undefined;
    clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      if (mine === generation) interrupt('timeout');
    }, WATCHDOG_BASE_MS + text.length * WATCHDOG_MS_PER_CHAR);
    synth.speak(u);
    set('speaking');
  }

  return {
    status: () => status,
    voiceStatus,
    index: () => idx,
    snapshot,
    loadVoices,
    speak(next) {
      if (!synth) return;
      const busy = status === 'speaking';
      clearTimers();
      generation++;
      phrases = next;
      idx = 0;
      error = undefined;
      if (phrases.length === 0) {
        if (busy) synth.cancel();
        set('finished');
        return;
      }
      if (!busy) {
        speakFrom(0);
        return;
      }
      // Chromium sometimes drops a phrase spoken right after cancel(): wait a moment.
      synth.cancel();
      set('speaking');
      const mine = generation;
      startTimer = setTimeout(() => {
        startTimer = undefined;
        if (mine === generation) speakFrom(0);
      }, AFTER_CANCEL_DELAY_MS);
    },
    pause() {
      if (!synth || status !== 'speaking') return;
      // Emulated everywhere: pause() cancels the speech on Chrome Android, so keep only the phrase index.
      clearTimers(); // also drops a start that was waiting out the 50 ms after cancel()
      generation++; // events of the cancelled utterance become stale
      synth.cancel();
      set('paused');
    },
    resume() {
      if (!synth) return;
      if ((status === 'paused' || status === 'interrupted') && idx < phrases.length) {
        generation++;
        speakFrom(idx);
      }
    },
    stop() {
      if (!synth) return;
      const wasActive = status !== 'idle';
      clearTimers();
      generation++;
      if (wasActive) synth.cancel();
      idx = 0;
      error = undefined;
      set('idle');
    },
    verifyAlive() {
      if (synth && status === 'speaking' && !startTimer && !synth.speaking) interrupt('lost');
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let shared: TtsEngine | undefined;

/** The one engine of the page (voices are loaded once). Not used by tests. */
export function getTtsEngine(): TtsEngine {
  shared ??= createTtsEngine({
    synth: 'speechSynthesis' in window ? (window.speechSynthesis as unknown as SynthLike) : undefined,
    Utterance: window.SpeechSynthesisUtterance,
  });
  return shared;
}
