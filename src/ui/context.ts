import type { Button, CardsFile, Progress } from '../types';

export interface AppContext {
  file: CardsFile;
  progress(): Progress;
  today(): string;
  record(cardId: string, button: Button): void;
  replaceProgress(next: Progress): void;
  navigate(hash: string): void;
  /** Runs once when the user leaves the current screen (route change); for timers, listeners, speech. */
  onLeave(fn: () => void): void;
}
