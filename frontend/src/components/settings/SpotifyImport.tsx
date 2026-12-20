import {ServiceMark,TransferStage} from './TransferStage';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { collectLibrary } from '../../services/browserCollection';
import { FileUp } from 'lucide-react';
import { api, apiClient } from '../../api/client';
import {
  countUnsupportedSpotifyRows, importSpotifyLibrary, parseSpotifyLibrary,
  type ImportSource, type SpotifyImportFailure, type SpotifyLibrary,
} from '../../services/spotifyImport';
import { COLLECTION_CSV_EXAMPLE, readMetadataFiles } from '../../services/collectionMetadataImport';
import { useUserStore } from '../../store/userStore';
import { isNativeClient, nativeCall } from '../../platform/nativeBridge';
import { readSpotifyExport, SpotifyExportError } from '../../services/spotifyExportFiles';
import { SoundCloudPlayer } from './SoundCloudPlayer';

const storageKey = (owner: number, source: ImportSource) => `spoty:${source}-import-pending:${owner}`;
const typeLabel = { artist: 'Исполнитель', track: 'Трек', album: 'Альбом', playlist: 'Плейлист' };
const sourceLabel = { spotify: 'Spotify', yandex: 'Яндекс Музыка' };
type TransferResult = Awaited<ReturnType<typeof importSpotifyLibrary>>;
type LocalSelection = { owner: number; source: ImportSource; library: SpotifyLibrary; unsupported: number; duplicates: number };

function readPending(owner: number, source: ImportSource): SpotifyImportFailure[] {
  try {
    const rows: SpotifyImportFailure[] = JSON.parse(localStorage.getItem(storageKey(owner, source)) || '[]');
    return Array.isArray(rows) ? rows.slice(0, 1000).filter(row => row && typeof row.label === 'string'
      && Object.prototype.hasOwnProperty.call(typeLabel, row.kind) && typeof row.spotifyId === 'string') : [];
  } catch {
    return [];
  }
}

function Summary({ data }: { data: Pick<TransferResult, 'artists' | 'tracks' | 'playlists' | 'albums'> }) {
  return <>Артисты: {data.artists} · треки: {data.tracks} · плейлисты: {data.playlists} · альбомы: {data.albums}</>;
}

function Failures({ rows, source, title }: { rows: SpotifyImportFailure[]; source: ImportSource; title: string }) {
  if (!rows.length) return null;
  return <details className="mt-3 text-sm">
    <summary>{title}: {rows.length}</summary>
    <ul className="mt-2 max-h-40 list-disc overflow-y-auto pl-4">
      {rows.slice(0, 1000).map(({ label, kind, spotifyId }, index) => <li key={index} className="break-words">
        <span className="text-zinc-400">{typeLabel[kind]} · </span>{label}
        {source === 'spotify' && /^[A-Za-z0-9]{22}$/.test(spotifyId) && <> · <a className="text-emerald-300"
          href={`https://open.spotify.com/${kind}/${spotifyId}`} target="_blank" rel="noreferrer">Spotify</a></>}
      </li>)}
    </ul>
  </details>;
}

export function SpotifyImport() {
  const owner = useUserStore(state => state.user?.telegram_id);
  const [source, setSource] = useState<ImportSource>('spotify');
  const [selection, setSelection] = useState<LocalSelection>();
  const [stage,setStage]=useState(false);
  const [count,setCount]=useState<[number,number]>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<TransferResult>();
  const [result, setResult] = useState<TransferResult>();
  const [pending, setPending] = useState<{ owner: number; source: ImportSource; rows: SpotifyImportFailure[] }>();
  const [enabled, setEnabled] = useState(false);
  const [authorization, setAuthorization] = useState<{ owner: number; id: string; authorize_url: string }>();
  const [emptySections,setEmptySections]=useState<string[]>([]);
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const retryLibrary = useRef<SpotifyLibrary>();
  const scan = useRef<AbortController>();
  useEffect(() => () => { scan.current?.abort(); scan.current = undefined; }, [owner,source]);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const currentOwner = () => mounted.current ? useUserStore.getState().user?.telegram_id : undefined;
  const resetSelection = () => {
    retryLibrary.current = undefined;
    setCount(undefined);
    setStage(false);
    setSelection(undefined);
    setPreview(undefined);
    setResult(undefined);
    setUnavailable([]);
    setEmptySections([]);
    setProgress('');
    setError('');
  };
  useEffect(() => {
    setBusy(false);
    resetSelection();
    setAuthorization(undefined);
    setPending(owner && owner !== 999999999 ? { owner, source, rows: readPending(owner, source) } : undefined);
  }, [owner, source]);
  useEffect(() => {
    const controller = new AbortController();
    apiClient.get('/spotify-import/config', { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setEnabled(response.data?.enabled === true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!authorization || !owner || authorization.owner !== owner || source !== 'spotify') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const deadline = Date.now() + 900_000;
    const poll = async () => {
      try {
        if (Date.now() >= deadline) throw new Error('Expired authorization');
        const { data } = await apiClient.get(`/spotify-import/status/${encodeURIComponent(authorization.id)}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted || currentOwner() !== owner) return;
        if (data.status === 'error') setError(data.message || 'Spotify не подтвердил вход.');
        else if (data.status === 'ready') {
          const files = [data.library];
          setUnavailable(Array.isArray(data.library?.unavailable) ? data.library.unavailable : []);
          const library = parseSpotifyLibrary(files);
          if (Object.values(library).some(items => items.length)) {
            setAuthorization(undefined);
            await transfer(library, false);
            return;
          } else setError('В Spotify не найдено доступных музыкальных записей для переноса.');
        } else {
          setProgress(data.status === 'reading' ? 'Читаем медиатеку Spotify…' : 'Подтверди вход в открывшемся браузере.');
          timer = setTimeout(() => void poll(), 2000);
          return;
        }
      } catch {
        if (controller.signal.aborted || currentOwner() !== owner) return;
        setError('Подключение к Spotify прервалось. Попробуй ещё раз.');
      }
      setAuthorization(undefined);
      setProgress('');
    };
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [authorization, owner, source]);
  if (!owner || owner === 999999999) return null;
  const selected = selection?.owner === owner && selection.source === source ? selection : undefined;
  const sourceBusy = busy || Boolean(authorization);

  const connect = async () => {
    const native = isNativeClient();
    const popup = native ? null : window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    resetSelection();
    setBusy(true);
    try {
      const { data } = await apiClient.post('/spotify-import/start');
      if (currentOwner() !== owner) { popup?.close(); return; }
      const url = new URL(data.authorize_url);
      if (url.origin !== 'https://accounts.spotify.com' || url.pathname !== '/authorize') throw new Error('Invalid Spotify link');
      if (native) await nativeCall('openExternal', { url: url.href });
      else if (popup) popup.location.href = url.href;
      if (currentOwner() === owner) setAuthorization({ owner, id: data.id, authorize_url: url.href });
    } catch {
      popup?.close();
      if (currentOwner() === owner) setError('Не удалось открыть вход в Spotify. Попробуй ещё раз.');
    } finally {
      if (currentOwner() === owner) setBusy(false);
    }
  };

  const browserImport = async () => {
    if (sourceBusy || scan.current) return;
    const controller = new AbortController();
    scan.current = controller;
    resetSelection();
    setStage(true);
    setProgress('Открываю окно входа…');
    setBusy(true);
    try {
      const data = await collectLibrary(source,controller.signal,setProgress);
      if (controller.signal.aborted || currentOwner() !== owner) return;
      setUnavailable(data.skipped);
      setEmptySections(data.emptySections);
      scan.current = undefined;
      await transfer(data.library,false);
    } catch (error) {
      if (!controller.signal.aborted && currentOwner() === owner) {
        setError(error instanceof Error ? error.message : 'Не удалось прочитать медиатеку.');
        setProgress('');
        setBusy(false);
      }
    } finally { if (scan.current === controller) scan.current = undefined; }
  };

  const selectFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (!files.length) return;
    resetSelection();
    setBusy(true);
    try {
      const parsed = source === 'spotify' ? await readSpotifyExport(files).then(data => ({
        library: parseSpotifyLibrary(data), unsupported: countUnsupportedSpotifyRows(data), duplicates: 0,
      })) : await readMetadataFiles(files);
      if (currentOwner() !== owner) return;
      if (!Object.values(parsed.library).some(list => list.length)) {
        const skipped = parsed.unsupported ? ` Не удалось прочитать или не поддерживается записей: ${parsed.unsupported}.` : '';
        setError('В файлах нет музыкальных записей поддерживаемого формата.' + skipped);
        return;
      }
      setSelection({ source, owner, ...parsed });
    } catch (cause) {
      if (currentOwner() !== owner) return;
      setError(cause instanceof SpotifyExportError || (source === 'yandex' && cause instanceof Error && !(cause instanceof SyntaxError))
        ? cause.message : 'Не удалось прочитать файл. Проверь формат и выбери музыкальные данные.');
    } finally {
      if (currentOwner() === owner) setBusy(false);
    }
  };

  const run = async (dryRun: boolean) => {
    if (!selected || sourceBusy || currentOwner() !== owner || (!dryRun && !preview)) return;
    if(!dryRun)setStage(true);
    await transfer(selected.library, dryRun);
  };

  const transfer = async (library: SpotifyLibrary, dryRun: boolean) => {
    if (currentOwner() !== owner) return;
    if(!dryRun)setStage(true);
    retryLibrary.current = undefined;
    setCount(undefined);
    setError('');
    if (dryRun) setPreview(undefined);
    setResult(undefined);
    setBusy(true);
    setProgress(dryRun ? 'Проверяем совпадения. Медиатека не изменится…' : 'Переносим совпавшие записи…');
    try {
      const completed = await importSpotifyLibrary(library, owner, currentOwner, setProgress, { source, dryRun, onCount:(n,total)=>setCount([n,total]) });
      if (currentOwner() !== owner) return;
      if (dryRun) setPreview(completed);
      else {
        setResult(completed);
        setPending({ owner, source, rows: completed.failures });
        try {
          if (completed.failures.length) localStorage.setItem(storageKey(owner, source), JSON.stringify(completed.failures.slice(0, 1000)));
          else localStorage.removeItem(storageKey(owner, source));
        } catch { /* The current result remains available if storage is full. */ }
      }
    } catch (cause) {
      if (currentOwner() === owner) {
        if (!dryRun) retryLibrary.current = library;
        setError(cause instanceof Error ? cause.message : 'Не удалось закончить перенос. Попробуй ещё раз.');
      }
    } finally {
      if (currentOwner() === owner) {
        if (!dryRun) {
          const state = useUserStore.getState();
          void Promise.allSettled([state.refreshPlaylists(), state.refreshFavorites(), api.getMyFollowing().then(artists => {
            if (currentOwner() === owner) useUserStore.setState({ followedArtists: artists, followedArtistIds: new Set(artists.map(artist => artist.id)) });
          })]);
        }
        setProgress('');
        setBusy(false);
      }
    }
  };

  const oauth=source==='spotify' && enabled;
  const cancelScan=()=>{scan.current?.abort();scan.current=undefined;setBusy(false);setStage(false);setProgress('')};
  return <section className="spoty-setting-section mt-panel" data-source={source} aria-label="Перенос медиатеки">
    <h3>Перенос медиатеки</h3>
    <p>Выбери, откуда перенести любимые треки, подписки, альбомы и плейлисты.</p>
    <div role="group" aria-label="Источник музыкальной коллекции" className="mt-pick">
      {(['spotify','yandex'] as const).map(kind=><button type="button" key={kind} aria-pressed={kind===source}
        disabled={sourceBusy} onClick={()=>setSource(kind)}><ServiceMark source={kind}/>{sourceLabel[kind]}</button>)}
    </div>
    {oauth ? <button type="button" className="mt-start" disabled={sourceBusy} onClick={()=>void connect()}>Перенести из Spotify</button> :
      isNativeClient() && <button type="button" className="mt-start" disabled={sourceBusy}
        onClick={()=>void browserImport()}>Перенести из {source==='spotify'?'Spotify':'Яндекс Музыки'}</button>}
    {isNativeClient() && !oauth && <p>Войди в аккаунт в открывшемся окне. Spoty перенесёт доступные списки автоматически.</p>}
    {authorization && authorization.owner===owner && <div>
      <a href={authorization.authorize_url} target="_blank" rel="noreferrer">Открыть вход в Spotify</a>
      <button type="button" onClick={()=>{setAuthorization(undefined);setProgress('')}}>Отмена</button>
    </div>}
    {stage && <TransferStage source={source} count={count} result={result} error={error} skipped={unavailable} emptySections={emptySections}
      retry={error && retryLibrary.current ? () => { if (!sourceBusy && retryLibrary.current) void transfer(retryLibrary.current,false); } : undefined}
      progress={progress} cancel={scan.current ? cancelScan : undefined} close={()=>setStage(false)}/>}
    <details key={source} className="mt-files" open={!isNativeClient()&&!oauth}>
      <summary>Импорт из файла</summary>
      {source === 'spotify' ? <>
      <p>Подписка не нужна для ZIP «Данные аккаунта» или музыкальных JSON из <a className="underline" href="https://www.spotify.com/account/privacy/" target="_blank" rel="noreferrer">настроек приватности Spotify</a>. Импортируем сохранённое, а не аудио.</p>
    </> : <>
      <p>Переноси музыкальные списки из Яндекс Музыки через CSV или JSON с названиями и исполнителями. Вход в Яндекс и подписка для этого способа не нужны.</p>
      <p><a className="underline" href="https://yandex.ru/support/id/ru/personal-data" target="_blank" rel="noreferrer">Как запросить архив Яндекс ID</a>. Полный архив не загружай: его формат не подтверждён для импорта. Используй музыкальные данные в формате ниже.</p>
      <details className="mt-2 text-sm"><summary>Формат файла и пример</summary>
        <p>CSV: track — любимый трек, artist — подписка, album — альбом, playlist_track — трек плейлиста. Пустой тип означает обычный трек или трек указанного плейлиста.</p>
        <a className="underline" download="spoty-import-example.csv"
          href={`data:text/csv;charset=utf-8,${encodeURIComponent('\uFEFF' + COLLECTION_CSV_EXAMPLE)}`}>Скачать пример CSV</a>
        <p>JSON: массив таких же строк или объект с массивами artists, tracks, albums и playlists. У плейлиста укажи name и массив tracks; у треков — title, artist и необязательный album.</p>
      </details>
    </>}
    <label className="spoty-setting-row">
      <FileUp size={18} aria-hidden="true" />
      <span className="min-w-0 flex-1">Файлы {source === 'spotify' ? 'Spotify' : 'Яндекс Музыки'}
        <input type="file" accept={source === 'spotify' ? '.zip,.json,application/zip,application/json' : '.csv,.json,text/csv,application/json'}
          multiple disabled={sourceBusy} aria-label={source === 'spotify' ? 'Файлы Spotify' : 'Файлы Яндекс Музыки'}
          onChange={event => void selectFiles(event)} className="mt-2 block max-w-full text-xs" />
      </span>
    </label>
    {selected && <div className="mt-3 space-y-2 text-sm">
      <p>В файле: <Summary data={{ artists: selected.library.artists.length, tracks: selected.library.tracks.length,
        playlists: selected.library.playlists.length, albums: selected.library.albums.length }} />.</p>
      {selected.duplicates > 0 && <p>Дубликаты в файле пропущены: {selected.duplicates}.</p>}
      {selected.unsupported > 0 && <p>Неподдерживаемые записи пропущены: {selected.unsupported}.</p>}
      <p>Файлы читаются здесь. При проверке названия ищутся в каталоге Spoty. Аудио, подкасты и историю не переносим.</p>
      {selected.library.albums.length > 0 && <p>Сохранённые альбомы появятся как приватные плейлисты.</p>}
      <button type="button" className="spoty-setting-action" disabled={sourceBusy} onClick={() => void run(true)}>Проверить совпадения</button>
    </div>}
    {preview && <div className="mt-3 space-y-2 text-sm">
      <p role="status">Найдено: <Summary data={preview} />.</p>
      <p>Уже есть, без дублей: <Summary data={preview.existing} />.</p>
      <Failures rows={preview.failures} source={source} title="Не найдено или совпадение неоднозначно" />
      <button type="button" className="spoty-setting-action"
        disabled={sourceBusy || !(preview.artists || preview.tracks || preview.playlists || preview.albums)}
        onClick={() => void run(false)}>{result ? 'Повторить импорт' : 'Перенести в медиатеку'}</button>
    </div>}
    </details>
    {!stage && progress && <p role="status" className="mt-3 break-words">{progress}</p>}
    {!stage && error && <p role="alert" className="mt-3 text-rose-300">{error}</p>}
    {unavailable.length > 0 && <p className="mt-2 text-sm">Не удалось проверить разделы и плейлисты — {unavailable.join(', ')}.</p>}
    {result && <p role="status" className="mt-3 text-sm">Сопоставлено в медиатеке: <Summary data={result} />.</p>}
    {pending?.owner === owner && pending.source === source && <Failures rows={pending.rows} source={source} title="Не удалось сопоставить" />}
    {source==="spotify" && <SoundCloudPlayer />}
  </section>;
}
