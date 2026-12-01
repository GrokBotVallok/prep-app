import { countCards } from '../leitner';
import { exportFileName, parseProgress, serializeProgress } from '../progress';
import type { AppContext } from './context';
import { download, el } from './dom';
import { listenHash, reviewHash } from './router';

function counts(ctx: AppContext, topic: string): string {
  const c = countCards(ctx.file.cards, ctx.progress(), topic, ctx.today());
  return `к повторению: ${c.due}, новых: ${c.fresh}`;
}

export function renderTopics(ctx: AppContext): HTMLElement {
  const all = countCards(ctx.file.cards, ctx.progress(), 'all', ctx.today());
  const fileInput = el('input');
  fileInput.type = 'file';
  fileInput.accept = 'application/json,.json';
  fileInput.hidden = true;
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    const parsed = parseProgress(await f.text());
    fileInput.value = '';
    if (!parsed.ok) {
      alert(`Не удалось импортировать: ${parsed.error}`);
      return;
    }
    const n = Object.keys(ctx.progress().cards).length;
    const m = Object.keys(parsed.progress.cards).length;
    if (confirm(`Заменить текущий прогресс (${n} карточек) прогрессом из файла (${m} карточек)?`)) {
      ctx.replaceProgress(parsed.progress);
    }
  });

  const listenButton = el('button', { class: 'listen-entry', onclick: () => ctx.navigate(listenHash('all')) }, 'Слушать сегодня');
  listenButton.disabled = all.due + all.fresh === 0;

  const row = (title: string, topic: string) =>
    el('button', { class: 'topic', onclick: () => ctx.navigate(reviewHash(topic)) },
      el('span', { class: 'topic-title' }, title),
      el('span', { class: 'topic-counts' }, counts(ctx, topic)));

  return el('main', {},
    el('section', { class: 'today' },
      el('div', { class: 'today-due' }, `К повторению сегодня: ${all.due}`),
      el('div', { class: 'today-new' }, `новых: ${all.fresh}`),
      el('button', { class: 'primary', onclick: () => ctx.navigate(reviewHash('all')) }, 'Начать'),
      listenButton),
    el('nav', { class: 'topics' },
      row('Все темы', 'all'),
      ...ctx.file.topics.map((t) => row(t.title, t.id))),
    el('footer', {},
      el('button', { onclick: () => download(exportFileName(ctx.today()), serializeProgress(ctx.progress())) }, 'Экспорт прогресса'),
      el('button', { onclick: () => fileInput.click() }, 'Импорт прогресса'),
      fileInput));
}
