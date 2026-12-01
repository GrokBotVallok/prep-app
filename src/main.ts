import './ui/styles.css';
import rawCards from './data/cards.json';
import { validateCards } from './cards';
import { localToday } from './dates';
import { emptyProgress, loadProgress, recordAnswer, saveProgress, STORAGE_KEY, type KeyValueStore } from './progress';
import type { CardsFile, Progress } from './types';
import type { AppContext } from './ui/context';
import { download, el } from './ui/dom';
import { renderReview } from './ui/review';
import { parseRoute } from './ui/router';
import { renderTopics } from './ui/topics';

function openStorage(): { store: KeyValueStore; persistent: boolean } {
  try {
    const probe = `${STORAGE_KEY}.probe`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return { store: window.localStorage, persistent: true };
  } catch {
    const mem: Record<string, string> = {};
    return { store: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => void (mem[k] = v) }, persistent: false };
  }
}

function start(root: HTMLElement): void {
  let file: CardsFile;
  try {
    file = validateCards(rawCards);
  } catch (e) {
    root.replaceChildren(el('div', { class: 'error' }, `Ошибка в cards.json: ${(e as Error).message}`));
    return;
  }

  const { store, persistent } = openStorage();
  let saved = persistent;
  const today = () => localToday(new Date());
  const loaded = loadProgress(store, new Date());

  if (!loaded.ok) {
    root.replaceChildren(el('main', { class: 'error' },
      el('p', {}, `Прогресс повреждён: ${loaded.error}`),
      el('button', { onclick: () => download(`prep-progress-corrupted-${today()}.json`, loaded.raw) }, 'Скачать сырое значение'),
      el('button', {
        class: 'primary',
        onclick: () => {
          saveProgress(store, emptyProgress(new Date()));
          location.reload();
        },
      }, 'Начать с пустого')));
    return;
  }

  let progress: Progress = loaded.progress;
  const banner = el('div', { class: 'banner' }, 'Прогресс не сохраняется');
  const view = el('div');
  const ctx: AppContext = {
    file,
    progress: () => progress,
    today,
    record: (cardId, button) => {
      progress = recordAnswer(progress, cardId, button, today(), new Date());
      saved = saveProgress(store, progress) && persistent;
      banner.hidden = saved;
    },
    replaceProgress: (next) => {
      progress = next;
      saved = saveProgress(store, progress) && persistent;
      banner.hidden = saved;
      route();
    },
    navigate: (hash) => {
      if (location.hash === hash) route();
      else location.hash = hash;
    },
  };

  function route(): void {
    const r = parseRoute(location.hash);
    const known = r.name === 'review' && (r.topic === 'all' || file.topics.some((t) => t.id === r.topic));
    if (r.name === 'review' && !known) {
      location.hash = '#/';
      return;
    }
    view.replaceChildren(r.name === 'review' ? renderReview(ctx, r.topic) : renderTopics(ctx));
    window.scrollTo(0, 0);
  }

  banner.hidden = saved;
  root.replaceChildren(banner, view);
  window.addEventListener('hashchange', route);
  route();
}

start(document.getElementById('app') as HTMLElement);
