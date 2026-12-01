export type Route = { name: 'topics' } | { name: 'review'; topic: string } | { name: 'listen'; topic: string };

export function parseRoute(hash: string): Route {
  const m = /^#\/review\/([a-z0-9-]+)$/.exec(hash);
  if (m) return { name: 'review', topic: m[1] };
  const l = /^#\/listen(?:\/([a-z0-9-]+))?$/.exec(hash);
  if (l) return { name: 'listen', topic: l[1] ?? 'all' };
  return { name: 'topics' };
}

export function reviewHash(topic: string): string {
  return `#/review/${topic}`;
}

export function listenHash(topic: string): string {
  return `#/listen/${topic}`;
}
