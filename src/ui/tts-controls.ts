import type { TtsEngine, TtsSnapshot } from '../tts';
import { errorNotice, primaryControl, voiceNotice } from '../tts-view';
import { el } from './dom';

/**
 * «Слушать / Пауза / Продолжить» + «Стоп» and the fallback messages.
 * `phrases()` is called inside the click handler, so the first speak() stays synchronous with the tap.
 */
export function renderTtsControls(engine: TtsEngine, phrases: () => string[], onLeave: (fn: () => void) => void): HTMLElement {
  const root = el('div', { class: 'tts' });
  let key = '';
  const paint = (s: TtsSnapshot) => {
    const next = [s.status, s.voice, s.error ?? ''].join('|');
    if (next === key) return; // a phrase change must not rebuild the buttons under the user's finger
    key = next;
    const notices = [voiceNotice(s.voice), errorNotice(s.status, s.error)]
      .filter((t): t is string => t !== null)
      .map((t) => el('p', { class: 'muted' }, t));
    const primary = primaryControl(s.status);
    if (primary === null) {
      root.replaceChildren(...notices);
      return;
    }
    const run = {
      speak: () => engine.speak(phrases()),
      pause: () => engine.pause(),
      resume: () => engine.resume(),
    }[primary.action];
    root.replaceChildren(
      el('div', { class: 'tts-buttons' },
        el('button', { class: 'primary', onclick: run }, primary.label),
        el('button', { onclick: () => engine.stop() }, 'Стоп')),
      ...notices);
  };
  paint(engine.snapshot());
  onLeave(engine.subscribe(paint));
  return root;
}
