import { topicTitle } from '../cards';
import { listenQueue, startListenSession, type ListenSnapshot } from '../listen-session';
import { getTtsEngine, type TtsSnapshot } from '../tts';
import { errorNotice, voiceNotice } from '../tts-view';
import { getWakeLock } from '../wake-lock';
import type { AppContext } from './context';
import { el } from './dom';
import { textBlock } from './review';
import { reviewHash } from './router';

const SCREEN_NOTE = 'Экран останется включённым, пока идёт чтение. Если заблокировать телефон или свернуть вкладку, озвучка может остановиться.';

/** A tap or click happened recently; without it Chrome refuses to start speech by itself. */
function hasUserGesture(): boolean {
  const activation = (navigator as { userActivation?: { isActive: boolean } }).userActivation;
  return activation === undefined || activation.isActive;
}

/** «Слушать сегодня»: plays today's queue. Never calls ctx.record, so progress cannot change. */
export function renderListen(ctx: AppContext, topic: string): HTMLElement {
  const root = el('main', { class: 'review listen' });
  const engine = getTtsEngine();
  const lock = getWakeLock();
  const title = topicTitle(ctx.file, topic);
  const exit = () => ctx.navigate('#/');

  // Checked before the session exists, so nothing is subscribed when there is nothing to play.
  const unsupported = engine.voiceStatus() === 'unsupported';
  if (unsupported || listenQueue(ctx, topic).length === 0) {
    root.replaceChildren(
      el('h1', {}, unsupported ? 'Озвучка недоступна' : 'Сегодня слушать нечего'),
      ...(unsupported ? [el('p', { class: 'muted' }, voiceNotice('unsupported') ?? '')] : []),
      el('button', { class: 'primary', onclick: exit }, 'К темам'));
    return root;
  }
  const session = startListenSession(ctx, topic, engine, lock);

  let key = '';
  const paint = () => {
    const s: ListenSnapshot = session.snapshot();
    const t: TtsSnapshot = engine.snapshot();
    const card = session.current();
    if (s.status === 'finished' || card === undefined) {
      root.replaceChildren(
        el('h1', {}, `Готово: прослушано ${s.listened} карточек. Прогресс не изменился.`),
        el('button', { class: 'primary', onclick: exit }, 'К темам'),
        el('button', { class: 'primary', onclick: () => ctx.navigate(reviewHash(topic)) }, 'Начать повторение'));
      return;
    }
    const main = s.status === 'idle' ? { label: 'Слушать', run: () => session.start() }
      : s.status === 'playing' ? { label: 'Пауза', run: () => session.pause() }
      : { label: 'Продолжить', run: () => session.resume() };
    const notes = [voiceNotice(t.voice), errorNotice(s.status === 'interrupted' ? 'interrupted' : 'idle', t.error)]
      .filter((x): x is string => x !== null);
    root.replaceChildren(
      el('header', {},
        el('span', {}, `Прослушивание · осталось: ${s.total - s.cardIndex}`),
        el('button', { class: 'link', onclick: exit }, 'Выйти')),
      el('div', { class: 'muted' }, `${title} · только прослушивание, прогресс не меняется`),
      textBlock(card.question, 'question'),
      textBlock(card.answer, 'answer'),
      el('div', { class: 'tts' },
        el('div', { class: 'tts-buttons' },
          el('button', { class: 'primary', onclick: main.run }, main.label),
          el('button', { onclick: () => session.stop() }, 'Стоп')),
        el('div', { class: 'listen-nav' },
          el('button', { onclick: () => session.prev() }, 'Назад'),
          el('button', { onclick: () => session.next() }, 'Дальше')),
        el('p', { class: 'muted' }, lock.active() ? 'Экран держится включённым' : SCREEN_NOTE),
        ...notes.map((n) => el('p', { class: 'muted' }, n))));
  };

  const repaint = () => {
    const s = session.snapshot();
    const t = engine.snapshot();
    const next = [s.status, s.cardIndex, s.listened, t.voice, t.error ?? '', lock.active()].join('|');
    if (next === key) return;
    key = next;
    paint();
  };

  const onVisible = () => {
    if (document.visibilityState === 'visible') engine.verifyAlive();
  };
  document.addEventListener('visibilitychange', onVisible);
  const offSession = session.subscribe(repaint);
  const offEngine = engine.subscribe(repaint);
  const offLock = lock.subscribe(repaint);
  ctx.onLeave(() => {
    document.removeEventListener('visibilitychange', onVisible);
    offSession();
    offEngine();
    offLock();
    session.dispose();
  });

  repaint();
  // Entered by a tap (navigate runs synchronously inside the click): start right here, still inside the gesture.
  if (hasUserGesture()) session.start();
  return root;
}
