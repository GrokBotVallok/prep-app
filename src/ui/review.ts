import { topicTitle } from '../cards';
import { buildSession, nextQueue } from '../leitner';
import { getTtsEngine } from '../tts';
import { speechPhrases } from '../tts-text';
import { splitCode } from '../text';
import type { Button, Card } from '../types';
import type { AppContext } from './context';
import { el } from './dom';
import { renderTtsControls } from './tts-controls';

export function textBlock(text: string, cls: string): HTMLElement {
  return el('div', { class: cls },
    ...splitCode(text).map((p) => (p.code ? el('pre', {}, el('code', {}, p.text)) : el('p', {}, p.text))));
}

export function renderReview(ctx: AppContext, topic: string): HTMLElement {
  const root = el('main', { class: 'review' });
  let queue: Card[] = buildSession(ctx.file.cards, ctx.progress(), topic, ctx.today());
  const title = topicTitle(ctx.file, topic);
  const exit = () => ctx.navigate('#/');
  const engine = getTtsEngine();
  let leaveControls: (() => void) | undefined;
  ctx.onLeave(() => {
    leaveControls?.();
    engine.stop();
  });

  const render = (shown: boolean) => {
    leaveControls?.();
    leaveControls = undefined;
    engine.stop(); // speech never leaks to the next card or screen
    const card = queue[0];
    if (card === undefined) {
      root.replaceChildren(
        el('h1', {}, 'На сегодня всё'),
        el('button', { class: 'primary', onclick: exit }, 'К темам'));
      return;
    }
    const onAnswer = (button: Button) => {
      ctx.record(card.id, button);
      queue = nextQueue(queue, button);
      render(false);
    };
    root.replaceChildren(
      el('header', {},
        el('span', {}, `${title} · осталось: ${queue.length}`),
        el('button', { class: 'link', onclick: exit }, 'Выйти')),
      textBlock(card.question, 'question'),
      shown
        ? el('div', {},
            textBlock(card.answer, 'answer'),
            renderTtsControls(engine, () => speechPhrases(card.answer), (fn) => (leaveControls = fn)),
            el('div', { class: 'answers' },
              el('button', { class: 'bad', onclick: () => onAnswer('dont-know') }, 'Не знаю'),
              el('button', { class: 'mid', onclick: () => onAnswer('hard') }, 'С трудом'),
              el('button', { class: 'good', onclick: () => onAnswer('know') }, 'Знаю')))
        : el('button', { class: 'primary', onclick: () => render(true) }, 'Показать ответ'));
  };
  render(false);
  return root;
}
