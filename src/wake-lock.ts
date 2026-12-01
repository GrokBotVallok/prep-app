interface SentinelLike {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', fn: () => void): void;
}

export interface WakeLockDeps {
  nav: { wakeLock?: { request(type: 'screen'): Promise<SentinelLike> } };
  doc: {
    visibilityState: string;
    addEventListener(type: 'visibilitychange', fn: () => void): void;
    removeEventListener(type: 'visibilitychange', fn: () => void): void;
  };
}

export interface WakeLock {
  supported(): boolean;
  active(): boolean;
  /** Safe to call from a click; never throws, a refusal just means the screen may go dark. */
  acquire(): Promise<void>;
  release(): Promise<void>;
  /** Called whenever the lock was taken, re-taken or released, so a screen can repaint its indicator. */
  subscribe(listener: () => void): () => void;
}

/** Screen Wake Lock for the listening session. The browser drops it when the page is hidden, so it is re-requested on visibilitychange. */
export function createWakeLock({ nav, doc }: WakeLockDeps): WakeLock {
  let wanted = false;
  let sentinel: SentinelLike | undefined;
  let requesting = false;
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const l of [...listeners]) l();
  };

  const held = () => sentinel !== undefined && !sentinel.released;

  async function request(): Promise<void> {
    if (!nav.wakeLock || held() || requesting) return;
    requesting = true;
    try {
      const s = await nav.wakeLock.request('screen');
      if (wanted) sentinel = s;
      else await s.release();
    } catch {
      // low battery, power saver, permissions policy: the session simply runs without the lock
    } finally {
      requesting = false;
      notify();
    }
  }

  const onVisibility = () => {
    if (wanted && doc.visibilityState === 'visible') void request();
  };

  return {
    supported: () => nav.wakeLock !== undefined,
    active: held,
    async acquire() {
      if (!nav.wakeLock) return;
      if (!wanted) {
        wanted = true;
        doc.addEventListener('visibilitychange', onVisibility);
      }
      await request();
    },
    async release() {
      wanted = false;
      doc.removeEventListener('visibilitychange', onVisibility);
      const s = sentinel;
      sentinel = undefined;
      try {
        await s?.release();
      } catch {
        // already released by the browser
      }
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

let shared: WakeLock | undefined;

export function getWakeLock(): WakeLock {
  shared ??= createWakeLock({ nav: navigator as never, doc: document });
  return shared;
}
