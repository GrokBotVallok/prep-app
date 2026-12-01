export type Route = { name: 'topics' } | { name: 'review'; topic: string };

export function parseRoute(hash: string): Route {
  const m = /^#\/review\/([a-z0-9-]+)$/.exec(hash);
  return m ? { name: 'review', topic: m[1] } : { name: 'topics' };
}

export function reviewHash(topic: string): string {
  return `#/review/${topic}`;
}
