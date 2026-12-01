import { buildSession } from './leitner';
import type { TtsEngine } from './tts';
import { speechPhrases } from './tts-text';
import type { WakeLock } from './wake-lock';
import type { AppContext } from './ui/context';
import type { Card } from './types';

export type ListenStatus = 'idle' | 'playing' | 'paused' | 'interrupted' | 'finished';

export interface ListenSnapshot {
  status: ListenStatus;
  cardIndex: number;
  total: number;
  /** Cards that were read to the end. */
  listened: number;
}

export interface ListenSession {
  readonly cards: Card[];
  current(): Card | undefined;
  snapshot(): ListenSnapshot;
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  next(): void;
  prev(): void;
  dispose(): void;
  subscribe(listener: (s: ListenSnapshot) => void): () => void;
}

interface Options {
  cards: Card[];
  engine: TtsEngine;
  wakeLock: WakeLock;
  gapMs?: number;
}

type Phase = 'idle' | 'playing' | 'gap' | 'paused' | 'interrupted' | 'finished';

/**
 * Plays a fixed card queue through the TTS engine. It only reads cards: it has no access to
 * progress writing, so listening can never change prep-app.progress.
 */
export function createListenSession({ cards, engine, wakeLock, gapMs = 1000 }: Options): ListenSession {
  const listeners = new Set<(s: ListenSnapshot) => void>();
  let phase: Phase = cards.length === 0 ? 'finished' : 'idle';
  let cardIndex = 0;
  let listened = 0;
  let gapTimer: ReturnType<typeof setTimeout> | undefined;
  let advancePending = false; // paused during the gap: the next card is still to be started
  let disposed = false;

  const snapshot = (): ListenSnapshot => ({
    status: phase === 'gap' ? 'playing' : phase,
    cardIndex,
    total: cards.length,
    listened,
  });
  const emit = () => {
    if (disposed) return;
    const s = snapshot();
    for (const l of [...listeners]) l(s);
  };
  const setPhase = (p: Phase) => {
    phase = p;
    emit();
  };
  const clearGap = () => {
    clearTimeout(gapTimer);
    gapTimer = undefined;
  };

  function playCard(): void {
    clearGap();
    advancePending = false;
    phase = 'playing';
    engine.speak(speechPhrases(cards[cardIndex].answer)); // synchronous: keeps the user gesture
    void wakeLock.acquire().then(emit);
    emit();
  }

  function finish(): void {
    clearGap();
    advancePending = false;
    engine.stop();
    void wakeLock.release();
    setPhase('finished');
  }

  function advance(): void {
    if (cardIndex + 1 >= cards.length) finish();
    else {
      cardIndex++;
      playCard();
    }
  }

  const unsubscribe = engine.subscribe((s) => {
    if (disposed) return;
    if (phase === 'playing' && s.status === 'finished') {
      listened++;
      if (cardIndex + 1 >= cards.length) {
        finish();
      } else {
        phase = 'gap';
        emit();
        gapTimer = setTimeout(() => {
          gapTimer = undefined;
          if (phase === 'gap') advance();
        }, gapMs);
      }
    } else if (phase === 'playing' && s.status === 'interrupted') {
      setPhase('interrupted');
    }
  });

  return {
    cards,
    current: () => cards[cardIndex],
    snapshot,
    start() {
      if (cards.length === 0 || phase === 'finished') return;
      playCard();
    },
    pause() {
      if (phase === 'gap') {
        clearGap();
        advancePending = true;
        setPhase('paused');
      } else if (phase === 'playing') {
        engine.pause();
        setPhase('paused');
      }
    },
    resume() {
      if (phase === 'paused' && advancePending) {
        advance();
      } else if (phase === 'paused' || phase === 'interrupted') {
        phase = 'playing';
        engine.resume();
        void wakeLock.acquire().then(emit);
        emit();
      }
    },
    stop() {
      if (phase === 'finished') return;
      clearGap();
      advancePending = false;
      engine.stop();
      void wakeLock.release();
      setPhase('idle');
    },
    next() {
      if (phase === 'finished') return;
      advance();
    },
    prev() {
      if (phase === 'finished') return;
      cardIndex = Math.max(0, cardIndex - 1);
      playCard();
    },
    dispose() {
      if (disposed) return;
      clearGap();
      unsubscribe();
      engine.stop();
      void wakeLock.release();
      disposed = true;
      listeners.clear();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** Today's queue exactly as the review session builds it (due first, then new). Read access only. */
export function listenQueue(ctx: Pick<AppContext, 'file' | 'progress' | 'today'>, topic: string): Card[] {
  return buildSession(ctx.file.cards, ctx.progress(), topic, ctx.today());
}

export function startListenSession(
  ctx: Pick<AppContext, 'file' | 'progress' | 'today'>,
  topic: string,
  engine: TtsEngine,
  wakeLock: WakeLock,
  options: { gapMs?: number } = {},
): ListenSession {
  return createListenSession({ cards: listenQueue(ctx, topic), engine, wakeLock, ...options });
}
