import type { SpotifyLibrary } from './spotifyImport';

type Row = Record<string, unknown>;
type Kind = 'track' | 'artist' | 'album' | 'playlist_track';
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5_000;
const asRow = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const field = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 250) : '';
const norm = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();

export const COLLECTION_CSV_EXAMPLE = [
  'type,title,artist,album,playlist',
  'track,Название трека,Имя артиста,Название альбома,',
  'artist,,Имя артиста,,',
  'album,Название альбома,Имя артиста,,',
  'playlist_track,Название трека,Имя артиста,,Имя плейлиста',
].join('\n');

function csv(input: string): Row[] {
  const separators = [',', ';', '\t'];
  const header = input.split(/\r?\n/, 1)[0].replace(/"(?:""|[^"])*"/g, '');
  const separator = separators.reduce((best, candidate) =>
    header.split(candidate).length > header.split(best).length ? candidate : best);
  const rows: string[][] = [];
  let cells: string[] = [], cell = '', quoted = false, closedQuote = false;
  const pushCell = () => { cells.push(cell); cell = ''; closedQuote = false; };
  const pushRow = () => {
    pushCell();
    if (cells.some(value => value.trim())) rows.push(cells);
    if (rows.length > MAX_ROWS + 1) throw new Error('В таблице больше 5 000 строк. Раздели её на несколько файлов.');
    cells = [];
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { quoted = false; closedQuote = true; }
      else cell += ch;
      continue;
    }
    if (ch === separator) pushCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      pushRow();
    } else if (closedQuote) {
      if (ch !== ' ') throw new Error('В CSV есть строка с неправильными кавычками.');
    } else if (ch === '"' && !cell.trim()) { cell = ''; quoted = true; }
    else if (ch === '"') throw new Error('В CSV есть строка с неправильными кавычками.');
    else cell += ch;
  }
  if (quoted) throw new Error('В CSV есть незакрытая кавычка.');
  if (cells.length || cell) pushRow();
  if (!rows.length) return [];
  const keys = rows.shift()!.map(norm);
  if (!keys.some(key => ['title','track name','track','name','название','artist','artist name','исполнитель'].includes(key))) {
    throw new Error('Не найдены столбцы названия или исполнителя. Начни с шаблона CSV.');
  }
  return rows.map(values => {
    if (values.length > keys.length) return { invalid: true };
    return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
  });
}

export function parseMetadataCollection(files: { name: string; text: string }[]) {
  const library: SpotifyLibrary = { artists: [], tracks: [], albums: [], playlists: [] };
  const seen = new Set<string>();
  const playlists = new Map<string, SpotifyLibrary['playlists'][number]>();
  let unsupported = 0, duplicates = 0, count = 0;
  const add = (value: unknown, implied?: Kind, playlist?: string) => {
    if (++count > MAX_ROWS) throw new Error('Выбрано больше 5 000 записей. Загружай коллекцию отдельными частями.');
    const data = asRow(value);
    const explicit = norm(field(data.type || data.kind || data['тип']));
    playlist ||= field(data.playlist || data['playlist name'] || data['плейлист']);
    const kind = implied || explicit || (playlist ? 'playlist_track' : 'track');
    const title = field(data.title || data.name || data.track || data['track name'] || data['название']);
    const artist = field(data.artist || data.artistName || data['artist name'] || data['исполнитель']);
    const album = field(data.album || data.albumName || data['album name'] || data['альбом']);
    const name = kind === 'artist' ? title || artist || field(value) : title;
    if ((implied && explicit && explicit !== implied && !(implied === 'playlist_track' && explicit === 'track'))
      || !name || !['track','artist','album','playlist_track'].includes(kind)
      || (kind !== 'artist' && !artist) || (kind === 'playlist_track' && !playlist)) {
      unsupported++; return;
    }
    const key = JSON.stringify([kind, kind === 'playlist_track' ? norm(playlist || '') : '', norm(name),
      kind === 'artist' ? '' : norm(artist), kind === 'artist' ? '' : norm(album)]);
    if (seen.has(key)) { duplicates++; return; }
    seen.add(key);
    const entry = { name, artist: kind === 'artist' ? '' : artist, album, id: '' };
    if (kind === 'playlist_track') {
      const playlistName = playlist!;
      const slug = norm(playlistName);
      let target = playlists.get(slug);
      if (!target) {
        target = { name: playlistName, key: slug, description: '', tracks: [] };
        playlists.set(slug, target);
        library.playlists.push(target);
      }
      target.tracks.push(entry);
    } else if (kind === 'track') library.tracks.push(entry);
    else if (kind === 'artist') library.artists.push(entry);
    else library.albums.push(entry);
  };
  const unsupportedList = (value: unknown) => Array.isArray(value) ? value.length : value == null ? 0 : 1;
  for (const file of files) {
    const text = file.text.replace(/^\uFEFF/, '').trim();
    if (/\.csv$/i.test(file.name)) {
      csv(text).forEach(entry => add(entry));
    } else if (/\.json$/i.test(file.name)) {
      const json: unknown = JSON.parse(text);
      if (Array.isArray(json)) { json.forEach(entry => add(entry)); continue; }
      const root = asRow(json);
      const arrays = ['artists','tracks','albums','playlists'];
      if (!arrays.some(key => Array.isArray(root[key]))) { unsupported++; continue; }
      for (const [key, kind] of [['artists','artist'],['tracks','track'],['albums','album']] as const) {
        if (Array.isArray(root[key])) root[key].forEach(value => add(value, kind));
      }
      if (Array.isArray(root.playlists)) for (const value of root.playlists) {
        const collection = asRow(value);
        const name = field(collection.name || collection.title);
        if (!name || !Array.isArray(collection.tracks) || !collection.tracks.length) { unsupported++; continue; }
        collection.tracks.forEach(entry => add(entry, 'playlist_track', name));
      }
      for (const key of ['episodes','shows','podcasts','audiobooks','history','streamingHistory']) {
        unsupported += unsupportedList(root[key]);
      }
    } else unsupported++;
  }
  return { library, unsupported, duplicates };
}

export async function readMetadataFiles(files: File[]) {
  const accepted = files.filter(file => /\.(csv|json)$/i.test(file.name));
  if (!accepted.length) throw new Error('Выбери CSV или JSON с названиями и исполнителями, не полный архив.');
  if (accepted.reduce((size, file) => size + file.size, 0) > MAX_BYTES) {
    throw new Error('Файлы превышают 5 МБ. Выбери только музыкальные списки или раздели их.');
  }
  const parsed = parseMetadataCollection(await Promise.all(accepted.map(async file => ({
    name: file.name, text: await file.text(),
  }))));
  return { ...parsed, unsupported: parsed.unsupported + files.length - accepted.length };
}
