import { readWorkshop } from './cybershoke';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Heart,
  Play,
  Search,
  Pause,
  Shuffle,
  SlidersHorizontal,
  X,
  Film,
  Image as Picture,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  VIDEO_PRESETS,
  useCustomizationStore,
} from '../../store/customizationStore';
import {
  useDecorativeHidden,
  useVisualMode,
} from '../../platform/visualPerformance';
import './backgroundWorkshop.css';

type Card = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  source: string;
  tag: string;
  video: boolean;
  preset?: string;
  popularity?: number;
  published?: number;
  keywords?: string;
};
const topics: Record<string, string> = {
  Все: 'landscape',
  Аниме: 'anime scenery',
  Природа: 'nature',
  Город: 'city night',
  Космос: 'space',
  Авто: 'cars',
  Игры: 'videogame',
  'Пиксель-арт': 'pixel art',
  Минимализм: 'minimalism',
  Абстракция: 'abstract',
  'Зимняя ночь': 'winter night snow',
  Киберпанк: 'cyberpunk neon',
  'Lo-Fi': 'lo-fi chill',
  Музыка: 'music synthwave',
  Прочее: '',
};
const tags: Record<string, string> = {
  fishing_frogs: 'Природа',
  bliss_minecraft: 'Игры',
  cat_sakura_pixel: 'Аниме',
  rainy_gta5: 'Игры',
  night_sakura: 'Аниме',
  mushling_dance: 'Природа',
  pepe_meditation: 'Пиксель-арт',
  sad_pepe_bus: 'Город',
  dark_gothic_castle: 'Аниме',
  silver_surfer: 'Космос',
  starlit_ocean: 'Природа',
  winter_city_pixel: 'Город',
  begonia_flower: 'Природа',
  loading_pixel: 'Пиксель-арт',
  lonely_tree_cosmic: 'Космос',
  cyber_pixel_city: 'Пиксель-арт',
};
const videos: Card[] = VIDEO_PRESETS.map((v) => ({
  id: v.id,
  preset: v.id,
  title: v.name.replace(/^[^\p{L}\p{N}]+/u, ''),
  url: v.videoUrl,
  thumb: v.previewUrl,
  tag: tags[v.id] || v.desc.split(' · ')[0],
  source: v.id.startsWith('wm')
    ? v.desc.split(' · ').slice(1).join(' · ')
    : 'Spoty',
  video: true,
}));
const modes = ['Все', 'Живые', 'Статичные', 'Избранное', 'Мои'];
const base = (url: string) => url.replace(/#spoty-pan$/, '');
const favoriteKey = 'spoty.workshop.v1';
function readFavorites(): Card[] {
  try {
    return JSON.parse(localStorage.getItem(favoriteKey) || '[]').filter(
      (x: Card) =>
        x &&
        typeof x.url === 'string' &&
        typeof x.title === 'string' &&
        (x.url.startsWith('/videos/') || x.url.startsWith('https://')),
    );
  } catch {
    return [];
  }
}
function Preview({
  card,
  active,
  activePan,
  apply,
}: {
  card: Card;
  active: boolean;
  activePan: boolean;
  apply: (pan: boolean) => void;
}) {
  const hidden = useDecorativeHidden(),
    economy = useVisualMode() === 'economy';
  const [playing, setPlaying] = useState(false),
    [error, setError] = useState(false),
    [pan, setPan] = useState(activePan);
  const prefs = useCustomizationStore();
  const [fit, setFit] = useState(
    prefs.bgFit === 'contain' ? ('contain' as const) : ('cover' as const),
  );
  const [pos, setPos] = useState(prefs.bgPosition);
  const [ratio, setRatio] = useState(innerWidth / innerHeight);
  const [dimensions, setDimensions] = useState('');
  const [saving, setSaving] = useState('');
  useEffect(() => {
    const resize = () => setRatio(innerWidth / innerHeight);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const installed =
    active &&
    (card.video || activePan === pan) &&
    prefs.bgFit === fit &&
    prefs.bgPosition === pos;
  const frame = { objectFit: fit, objectPosition: pos };
  async function download() {
    setSaving('Скачиваем…');
    try {
      const res = await fetch(card.url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      });
      if (
        !res.ok ||
        res.headers.get('content-type')?.split(';')[0] !==
          (card.video ? 'video/webm' : 'image/webp')
      )
        throw Error();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob());
      a.download = card.id + (card.video ? '.webm' : '.webp');
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      setSaving('');
    } catch {
      setSaving('Ошибка · Повторить');
    }
  }

  const [ready, setReady] = useState(false);
  return (
    <section className="ws-stage">
      <div className="ws-frame">
        <div
          className="ws-screen"
          style={{
            aspectRatio: String(ratio),
            maxWidth: Math.round(265 * ratio),
          }}
        >
          {card.video && playing && !hidden ? (
            <video
              style={frame}
              onLoadedMetadata={(e) =>
                setDimensions(
                  e.currentTarget.videoWidth +
                    ' × ' +
                    e.currentTarget.videoHeight,
                )
              }
              muted
              autoPlay
              playsInline
              loop
              poster={card.thumb}
              src={card.url}
              onPlaying={() => {
                setReady(true);
                setError(false);
              }}
              onError={() => {
                setPlaying(false);
                setError(true);
              }}
            />
          ) : (
            <img
              style={frame}
              alt=""
              src={
                card.video
                  ? card.thumb === card.url
                    ? undefined
                    : card.thumb
                  : card.url
              }
              className={pan && !hidden && !economy ? 'ws-pan' : ''}
              onLoad={(e) => {
                setReady(true);
                if (!card.video)
                  setDimensions(
                    e.currentTarget.naturalWidth +
                      ' × ' +
                      e.currentTarget.naturalHeight,
                  );
              }}
              onError={() => setError(true)}
            />
          )}
          {card.video && (
            <button
              type="button"
              className="ws-play"
              aria-label={playing ? 'Пауза' : 'Предпросмотр видео'}
              onClick={() => {
                setError(false);
                setPlaying(!playing);
                if (!playing) setReady(false);
              }}
            >
              {playing ? <Pause /> : <Play fill="currentColor" />}
            </button>
          )}
        </div>
      </div>
      <div className="ws-meta">
        <strong>{card.title}</strong>
        <small>
          {card.source} {dimensions}
        </small>
        <details>
          <summary>Настроить кадр</summary>
          <div className="ws-fit">
            <select
              aria-label="Размер фона"
              value={fit}
              onChange={(e) => {
                setFit(e.target.value as typeof fit);
                if (e.target.value === 'contain') setPan(false);
              }}
            >
              <option value="cover">Заполнить</option>
              <option value="contain">Целиком</option>
            </select>
            <select
              aria-label="Положение фона"
              value={pos}
              onChange={(e) => setPos(e.target.value as typeof pos)}
            >
              <option value="center">По центру</option>
              <option value="left">Слева</option>
              <option value="right">Справа</option>
              <option value="top">Сверху</option>
              <option value="bottom">Снизу</option>
            </select>
          </div>
          {!card.video && !economy && fit === 'cover' && (
            <label>
              <input
                type="checkbox"
                checked={pan}
                onChange={(e) => setPan(e.target.checked)}
              />{' '}
              Плавное движение
            </label>
          )}
        </details>
        {card.id.startsWith('cs-') &&
          !document.documentElement.classList.contains('native-android') &&
          /^https:\/\/cloud\.cybershoke\.net\/img\/ext-workshop\//.test(
            card.url,
          ) && (
            <button
              className="ws-save"
              type="button"
              disabled={saving === 'Скачиваем…'}
              onClick={download}
            >
              {saving || 'Скачать файл'}
            </button>
          )}

        {error && (
          <small role="alert">
            Фон не загрузился. Выбери другой или повтори просмотр.
          </small>
        )}
        {card.video && economy && (
          <small>В режиме экономии на фоне будет заставка.</small>
        )}
        <button
          type="button"
          className="ws-use"
          disabled={error || !ready || installed}
          onClick={() => {
            prefs.setBgFit(fit);
            prefs.setBgPosition(pos);
            apply(pan && fit === 'cover');
          }}
        >
          {installed ? (
            <>
              <Check size={16} /> Установлено
            </>
          ) : (
            'Установить'
          )}
        </button>
      </div>
    </section>
  );
}

export function BackgroundWorkshop({ apiKey }: { apiKey?: string } = {}) {
  const store = useCustomizationStore();
  const root = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setCompact(entry.contentRect.width <= 530),
    );
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  function choose(c: Card) {
    select(c);
    setOpened(true);
    if (compact)
      requestAnimationFrame(() =>
        root.current
          ?.querySelector('.ws-stage')
          ?.scrollIntoView({ block: 'nearest' }),
      );
  }
  const [mode, setMode] = useState('Все'),
    [tag, setTag] = useState('Все'),
    [query, setQuery] = useState(''),
    [term, setTerm] = useState('');
  const [order, setOrder] = useState('toplist'),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const [remote, setRemote] = useState<Card[]>([]),
    [more, setMore] = useState(false),
    [loading, setLoading] = useState(false),
    [failed, setFailed] = useState(false);
  const [favorites, setFavorites] = useState(readFavorites),
    [warning, setWarning] = useState('');
  const current =
    store.bgType === 'video_preset'
      ? videos.find((v) => v.id === store.videoPresetId)?.url
      : store.bgType === 'custom_url'
        ? base(store.customBgUrl)
        : '';
  const [selected, select] = useState<Card | undefined>();
  const [source, setSource] = useState('Все источники');
  const [filters, setFilters] = useState(false);
  const shared = mode !== 'Мои' && mode !== 'Избранное';
  useEffect(() => setOpened(false), [mode, term, tag, source, order]);
  const cs = shared && (source === 'Все источники' || source === 'CYBERSHOKE');
  const [external, setExternal] = useState<Card[]>([]);

  const [status, setStatus] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!cs) return;
    const ctrl = new AbortController();
    setStatus('Загружаем каталог…');
    readWorkshop(ctrl.signal, (rows) => {
      if (!ctrl.signal.aborted) setExternal(rows);
    })
      .then(() => {
        if (!ctrl.signal.aborted) setStatus('');
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setStatus('Не весь каталог доступен');
      });
    return () => ctrl.abort();
  }, [cs, reload]);
  const online =
    shared &&
    mode !== 'Живые' &&
    tag !== 'Прочее' &&
    (source === 'Все источники' || source === 'Wallhaven');
  useEffect(() => {
    const t = setTimeout(() => {
      setTerm(query.trim());
      setPage(1);
    }, 450);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    let live = true;
    if (page === 1) {
      setRemote([]);
      setMore(false);
    }
    setFailed(false);
    setLoading(online);
    if (!online) return;
    const q = [tag === 'Все' && term ? '' : topics[tag], term]
      .filter(Boolean)
      .join(' ');
    api
      .searchWallpapers(q, page, order, apiKey || undefined)
      .then((res) => {
        if (!live) return;
        const data = res.wallpapers
          .filter(
            (w) =>
              w.url?.startsWith('https://') && w.thumb?.startsWith('https://'),
          )
          .map((w) => ({
            id: 'wh' + w.id,
            url: w.url,
            thumb: w.thumb,
            title: (term || (tag !== 'Все' && tag) || 'Пейзаж') + ' · ' + w.id,
            source: 'Wallhaven · ' + w.resolution,
            video: false,
            tag,
          }));
        setRemote((prev) => (page === 1 ? data : prev.concat(data)));
        setMore(
          data.length > 0 &&
            page < 10 &&
            page * 24 < res.total &&
            order !== 'random',
        );
      })
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [tag, term, page, order, online, retry, apiKey]);
  const cards = useMemo(() => {
    const mine = store.savedBgUrls
      .filter((s) => s.type !== 'youtube' && s.type !== 'steam')
      .map(
        (s) =>
          videos.find((v) => v.url === s.url) || {
            id: s.id,
            title: s.title,
            url: base(s.url),
            thumb: s.previewUrl || s.url,
            source: 'Мои фоны',
            video: s.type === 'video',
            tag: 'Мои',
          },
      );
    const matches = (c: Card) =>
      (mode !== 'Живые' || c.video) &&
      (mode !== 'Статичные' || !c.video) &&
      (tag === 'Все' ||
        tag === c.tag ||
        (tag === 'Пиксель-арт' && c.id.includes('pixel')) ||
        (c.keywords || '')
          .toLowerCase()
          .split(' ')
          .includes(tag.toLowerCase())) &&
      [c.title, c.tag, c.id, c.source, c.keywords]
        .join(' ')
        .toLowerCase()
        .includes(term.toLowerCase());
    if (!shared)
      return (mode === 'Избранное' ? favorites : mine).filter(matches);
    const community = cs
      ? external
          .filter(matches)
          .sort((a, b) =>
            order === 'date_added'
              ? (b.published || 0) - (a.published || 0)
              : (b.popularity || 0) - (a.popularity || 0),
          )
      : [];
    const presets = videos.filter(
      (c) =>
        matches(c) &&
        (source === 'Все источники' || c.source.startsWith(source)),
    );
    const lists = [community, online ? remote : [], presets];
    const result: Card[] = [];
    for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++)
      for (const list of lists) if (list[i]) result.push(list[i]);
    return Array.from(new Map(result.map((c) => [c.url, c])).values());
  }, [
    mode,
    tag,
    term,
    remote,
    favorites,
    store.savedBgUrls,
    online,
    cs,
    external,
    source,
    order,
    shared,
  ]);
  const card =
    cards.find((c) => c.url === (selected?.url || current)) || cards[0];
  function favorite(c: Card) {
    const next = favorites.some((x) => x.url === c.url)
      ? favorites.filter((x) => x.url !== c.url)
      : [c, ...favorites];
    setFavorites(next);
    try {
      localStorage.setItem(favoriteKey, JSON.stringify(next));
      setWarning('');
    } catch {
      setWarning('Не удалось сохранить избранное на устройстве.');
    }
  }
  const sorting = (
    <select
      className="ws-order"
      aria-label="Сортировка"
      value={order}
      onChange={(e) => {
        setOrder(e.target.value);
        setPage(1);
      }}
    >
      <option value="toplist">Популярные</option>
      <option value="date_added">Новые</option>
    </select>
  );
  return (
    <div className="ws" ref={root}>
      <div className="ws-bar">
        <div className="ws-tabs">
          {modes.map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                setPage(1);
                setFilters(false);
                if (
                  m === 'Мои' ||
                  m === 'Избранное' ||
                  (m === 'Живые' && source === 'Wallhaven') ||
                  (m === 'Статичные' &&
                    ['Spoty', 'Wikimedia Commons'].includes(source))
                )
                  setSource('Все источники');
                if (m === 'Мои' || m === 'Избранное') {
                  setTag('Все');
                  setQuery('');
                  setTerm('');
                }
              }}
            >
              {m}
              {m === 'Избранное' && favorites.length
                ? ' ' + favorites.length
                : ''}
            </button>
          ))}
        </div>
        {shared && !compact && sorting}
      </div>
      <div className="ws-tools">
        <label className="ws-search">
          <Search size={16} />
          <input
            aria-label="Поиск фонов"
            placeholder={compact ? 'Поиск' : 'Название, тема или автор'}
            value={query}
            maxLength={70}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              aria-label="Очистить"
              onClick={() => setQuery('')}
            >
              <X size={15} />
            </button>
          )}
        </label>
        {shared && (
          <button
            type="button"
            className="ws-filter"
            aria-expanded={filters}
            onClick={() => setFilters(!filters)}
          >
            <SlidersHorizontal size={15} />
            {tag !== 'Все'
              ? tag
              : source !== 'Все источники'
                ? source
                : 'Категории'}
          </button>
        )}
        <button
          type="button"
          className="ws-shuffle"
          disabled={cards.length < 2}
          aria-label="Случайный фон"
          onClick={() => {
            const rest = cards.filter((x) => x !== card);
            choose(rest[Math.floor(Math.random() * rest.length)]);
          }}
        >
          <Shuffle size={17} />
        </button>
      </div>
      {filters && shared && (
        <div className="ws-panel">
          {compact && sorting}
          <div className="ws-chips">
            {Object.keys(topics).map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={tag === t}
                onClick={() => {
                  setTag(t);
                  setPage(1);
                  setFilters(false);
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="ws-bar">
            <select
              aria-label="Источник обоев"
              value={source}
              onChange={(e) => {
                setSource(e.target.value);
                setPage(1);
              }}
            >
              {[
                'Все источники',
                'Spoty',
                'CYBERSHOKE',
                'Wallhaven',
                'Wikimedia Commons',
              ]
                .filter((x) => mode !== 'Живые' || x !== 'Wallhaven')
                .filter(
                  (x) =>
                    mode !== 'Статичные' ||
                    !['Spoty', 'Wikimedia Commons'].includes(x),
                )
                .map((x) => (
                  <option key={x}>{x}</option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSource('Все источники');
                setTag('Все');
                setQuery('');
                setTerm('');
                setPage(1);
                setFilters(false);
              }}
            >
              Сбросить
            </button>
          </div>
        </div>
      )}
      {compact && opened && card && (
        <button
          type="button"
          className="ws-back"
          onClick={() => setOpened(false)}
        >
          Свернуть просмотр <X size={14} />
        </button>
      )}
      {card && (!compact || opened) && (
        <Preview
          key={card.url}
          card={card}
          active={current === card.url}
          activePan={
            current === card.url && store.customBgUrl.endsWith('#spoty-pan')
          }
          apply={(pan) => {
            if (card.preset) {
              store.setVideoPresetId(card.preset);
              store.setBgType('video_preset');
            } else {
              store.setCustomBgUrl(card.url + (pan ? '#spoty-pan' : ''));
              store.setBgType('custom_url');
            }
          }}
        />
      )}
      <div className="ws-grid" key={mode + tag + term + order + source}>
        {cards.map((c) => {
          const liked = favorites.some((x) => x.url === c.url);
          return (
            <div key={c.url} className="ws-card">
              <button
                type="button"
                className="ws-pick"
                aria-pressed={(!compact || opened) && card?.url === c.url}
                onClick={() => choose(c)}
              >
                <div>
                  {c.video && c.thumb === c.url ? (
                    <Film />
                  ) : (
                    <img
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.style.visibility = 'hidden';
                      }}
                      src={c.thumb}
                      alt=""
                    />
                  )}
                  <span>
                    {c.video ? <Film size={14} /> : <Picture size={14} />}
                  </span>
                  {current === c.url && (
                    <b>
                      <Check size={15} />
                    </b>
                  )}
                </div>
                <strong>{c.title}</strong>
              </button>
              <button
                type="button"
                className="ws-heart"
                aria-label={
                  (liked ? 'Убрать из избранного · ' : 'В избранное · ') +
                  c.title
                }
                aria-pressed={liked}
                onClick={() => favorite(c)}
              >
                <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="ws-foot" role="status">
        {warning ||
          (!cards.length
            ? loading || (cs && status.startsWith('Загружаем'))
              ? 'Ищем фоны…'
              : mode === 'Мои'
                ? 'Здесь появятся сохранённые изображения и видео.'
                : mode === 'Избранное' && !favorites.length
                  ? 'Нажми сердечко на понравившемся фоне.'
                  : 'Нет подходящих фонов. Попробуй другую категорию.'
            : '')}
        {cs && status.startsWith('Не весь') && (
          <button type="button" onClick={() => setReload((n) => n + 1)}>
            Повторить загрузку CYBERSHOKE
          </button>
        )}
        {online && !loading && (failed || more) && (
          <button
            type="button"
            onClick={() =>
              failed || !remote.length
                ? setRetry((n) => n + 1)
                : setPage((n) => n + 1)
            }
          >
            {failed ? 'Повторить загрузку Wallhaven' : 'Показать ещё'}
          </button>
        )}
      </div>
    </div>
  );
}
