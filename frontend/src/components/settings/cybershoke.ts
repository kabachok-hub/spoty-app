const categories: Record<string, string> = {
  other: 'Прочее',
  abstract: 'Абстракция',
  anime: 'Аниме',
  city: 'Город',
  nature: 'Природа',
  games: 'Игры',
  minimal: 'Минимализм',
  space: 'Космос',
};
function media(value: unknown) {
  if (typeof value !== 'string') return '';
  const url = new URL(value);
  return url.origin === 'https://cloud.cybershoke.net' &&
    !url.username &&
    !url.password &&
    url.pathname.startsWith('/img/ext-workshop/')
    ? url.href
    : '';
}
type Entry = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  source: string;
  tag: string;
  video: boolean;
  popularity: number;
  published: number;
  keywords: string;
};
let cache: { time: number; cards: Entry[] } | undefined;
export async function readWorkshop(
  signal: AbortSignal,
  show: (rows: Entry[]) => void,
) {
  if (cache && Date.now() - cache.time < 900000) {
    show(cache.cards);
    return;
  }
  const items = new Map<string, Entry>();
  let cursor = '';
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) {
    const params = new URLSearchParams({ type: 'bg', limit: '24' });
    if (cursor) params.set('cursor', cursor);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.throwIfAborted();
    signal.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, 18000);
    let data;
    try {
      const res = await fetch(
        'https://ext.cybershoke.net/api/v1/ext/workshop/list?' + params,
        {
          signal: controller.signal,
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
        },
      );
      if (!res.ok) throw Error('catalog unavailable');
      data = (await res.json()).data;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
    for (const row of data.items) {
      if (
        row?.type !== 'bg' ||
        !['video', 'image'].includes(row.media) ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(row.id)
      )
        continue;
      const video = row.media === 'video';
      const url = media(video ? row.clip : row.cover),
        thumb = media(row.thumb);
      if (!url || !thumb) continue;
      items.set(row.id, {
        id: 'cs-' + row.id,
        title: String(row.title || 'Фон').slice(0, 120),
        url,
        thumb,
        video,
        popularity: Number(row.stats?.installs) || 0,
        published: Number(row.published) || 0,
        keywords: Array.isArray(row.tags)
          ? row.tags.slice(0, 20).join(' ').slice(0, 500)
          : '',
        tag: categories[row.category] || 'Прочее',
        source:
          'CYBERSHOKE · ' +
          String(row.author?.nick || 'Автор неизвестен').slice(0, 70),
      });
    }
    show([...items.values()]);
    cursor = String(data.next ?? '');
    if (!cursor || items.size >= data.total) {
      if (!items.size || items.size < data.total) throw Error('incomplete');
      cache = { time: Date.now(), cards: [...items.values()] };
      return;
    }
    if (seen.has(cursor)) break;
    seen.add(cursor);
  }
  throw Error('incomplete');
}
