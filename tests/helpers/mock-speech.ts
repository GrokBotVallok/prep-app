/** Minimal speechSynthesis double: records calls, lets a test fire utterance events by hand. */
export class MockUtterance {
  text: string;
  lang = '';
  voice: MockVoice | null = null;
  rate = 1;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  constructor(text = '') {
    this.text = text;
  }
}

export interface MockVoice {
  name: string;
  lang: string;
  voiceURI: string;
  localService: boolean;
  default: boolean;
}

export const voice = (lang: string, over: Partial<MockVoice> = {}): MockVoice => ({
  name: `v-${lang}`,
  lang,
  voiceURI: `uri-${lang}-${over.localService === false ? 'net' : 'local'}`,
  localService: true,
  default: false,
  ...over,
});

export class MockSynth {
  voices: MockVoice[] = [];
  speaking = false;
  pending = false;
  spoken: MockUtterance[] = [];
  calls: string[] = [];
  private listeners = new Set<() => void>();

  getVoices(): MockVoice[] {
    return this.voices;
  }
  addEventListener(type: string, fn: () => void): void {
    if (type === 'voiceschanged') this.listeners.add(fn);
  }
  removeEventListener(type: string, fn: () => void): void {
    if (type === 'voiceschanged') this.listeners.delete(fn);
  }
  speak(u: MockUtterance): void {
    this.calls.push('speak');
    this.spoken.push(u);
    this.speaking = true;
  }
  cancel(): void {
    this.calls.push('cancel');
    this.speaking = false;
  }
  pause(): void {
    this.calls.push('pause');
  }
  resume(): void {
    this.calls.push('resume');
  }
  // test helpers
  setVoices(v: MockVoice[]): void {
    this.voices = v;
    for (const fn of [...this.listeners]) fn();
  }
  get last(): MockUtterance {
    return this.spoken[this.spoken.length - 1];
  }
  end(u: MockUtterance = this.last): void {
    this.speaking = false;
    u.onend?.();
  }
  fail(error: string, u: MockUtterance = this.last): void {
    this.speaking = false;
    u.onerror?.({ error });
  }
}
