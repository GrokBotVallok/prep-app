import { describe, expect, it } from 'vitest';
import { createWakeLock } from '../src/wake-lock';

class FakeSentinel {
  released = false;
  releaseCalls = 0;
  private fns: (() => void)[] = [];
  addEventListener(_t: 'release', fn: () => void) {
    this.fns.push(fn);
  }
  async release() {
    this.releaseCalls++;
    this.drop();
  }
  /** What the browser does when the document becomes hidden. */
  drop() {
    this.released = true;
    this.fns.forEach((f) => f());
  }
}

function setup(opts: { reject?: boolean; noApi?: boolean } = {}) {
  const sentinels: FakeSentinel[] = [];
  let visibility: 'visible' | 'hidden' = 'visible';
  let onVisible: (() => void) | undefined;
  const nav = opts.noApi
    ? {}
    : {
        wakeLock: {
          request: async (_t: 'screen') => {
            if (opts.reject) throw new Error('NotAllowedError');
            const s = new FakeSentinel();
            sentinels.push(s);
            return s;
          },
        },
      };
  const doc = {
    get visibilityState() {
      return visibility;
    },
    addEventListener: (_t: 'visibilitychange', fn: () => void) => void (onVisible = fn),
    removeEventListener: () => void (onVisible = undefined),
  };
  const lock = createWakeLock({ nav: nav as never, doc: doc as never });
  return {
    lock,
    sentinels,
    setVisibility: (v: 'visible' | 'hidden') => {
      visibility = v;
      onVisible?.();
    },
    hasListener: () => onVisible !== undefined,
  };
}

describe('wake lock notifications (so the UI can repaint)', () => {
  it('notifies after acquire, after a re-acquire on visibilitychange, and after release', async () => {
    const t = setup();
    let n = 0;
    t.lock.subscribe(() => n++);
    await t.lock.acquire();
    expect(n).toBe(1);
    t.setVisibility('hidden');
    t.sentinels[0].drop();
    t.setVisibility('visible');
    await tick();
    expect(n).toBe(2);
    await t.lock.release();
    expect(n).toBe(3);
  });
  it('unsubscribe stops notifications', async () => {
    const t = setup();
    let n = 0;
    const off = t.lock.subscribe(() => n++);
    off();
    await t.lock.acquire();
    expect(n).toBe(0);
  });
});

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('wake lock', () => {
  it('acquire requests a screen lock and reports active', async () => {
    const t = setup();
    await t.lock.acquire();
    expect(t.sentinels).toHaveLength(1);
    expect(t.lock.active()).toBe(true);
  });

  it('acquire twice does not stack locks', async () => {
    const t = setup();
    await Promise.all([t.lock.acquire(), t.lock.acquire()]);
    await t.lock.acquire();
    expect(t.sentinels).toHaveLength(1);
  });

  it('release releases the sentinel and stops re-acquiring on visibilitychange', async () => {
    const t = setup();
    await t.lock.acquire();
    await t.lock.release();
    expect(t.sentinels[0].releaseCalls).toBe(1);
    expect(t.lock.active()).toBe(false);
    t.setVisibility('visible');
    await tick();
    expect(t.sentinels).toHaveLength(1);
  });

  it('the browser drops the lock when the page is hidden; coming back visible requests a new one', async () => {
    const t = setup();
    await t.lock.acquire();
    t.setVisibility('hidden');
    t.sentinels[0].drop();
    expect(t.lock.active()).toBe(false);
    t.setVisibility('visible');
    await tick();
    expect(t.sentinels).toHaveLength(2);
    expect(t.lock.active()).toBe(true);
  });

  it('visible again while the lock is still held does not request another one', async () => {
    const t = setup();
    await t.lock.acquire();
    t.setVisibility('visible');
    await tick();
    expect(t.sentinels).toHaveLength(1);
  });

  it('a rejected request or a missing API never throws and the session goes on', async () => {
    const rejected = setup({ reject: true });
    await expect(rejected.lock.acquire()).resolves.toBeUndefined();
    expect(rejected.lock.active()).toBe(false);
    const none = setup({ noApi: true });
    await expect(none.lock.acquire()).resolves.toBeUndefined();
    expect(none.lock.supported()).toBe(false);
    await expect(none.lock.release()).resolves.toBeUndefined();
  });

  it('release removes the visibilitychange listener', async () => {
    const t = setup();
    await t.lock.acquire();
    expect(t.hasListener()).toBe(true);
    await t.lock.release();
    expect(t.hasListener()).toBe(false);
  });
});
