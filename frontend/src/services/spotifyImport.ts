import { api } from '../api/client';
import { isAxiosError } from 'axios';
import type { Album, Artist, Track } from '../api/types';

type Reference = { name: string; artist: string; album: string; id: string };
type Collection = { name: string; key: string; description: string; tracks: Reference[] };
export type SpotifyLibrary = { artists: Reference[]; tracks: Reference[]; albums: Reference[]; playlists: Collection[] };
export type ImportSource = 'spotify' | 'yandex';
const approved = new Map<string,[string,number]>([
  ['1wYWLZqmjHgZ0ieb7qUggj',['sc_2148708441',77]],
  ['2kMevXN8yECTsUlHMbSRIT',['sc_2160938463',94]],
  ['5OP8sVzmQR74cCTzxPuNE1',['sc_1991374855',216]],
  ['4WRfRJKjTH4g4we4nRsa6n',['sc_2249338898',67]]
]);
async function approvedRecording(id:string,favorites:Track[]) {
  const match=approved.get(id);
  if(!match)return;
  const [target,duration]=match;
  const t=favorites.find(x=>x.id===target) || await api.getTrack(target);
  return t?.id===target && t.duration===duration ? t : undefined;
}

type ImportOptions = { onCount?:(n:number,total:number)=>void; source?: ImportSource; dryRun?: boolean };
export type SpotifyImportFailure = { label: string; kind: 'artist' | 'track' | 'album' | 'playlist'; spotifyId: string };
type Row = Record<string, unknown>;

const row = (value: unknown): Row => value && typeof value === 'object' ? value as Row : {};
const items = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const string = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const normalized = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const same = (a: string, b: string) => normalized(a) === normalized(b);
const artistKey = (value: string) => normalized(value).replace(/^#+\s*(?=\p{L})/u, '').replace(/ё/g, 'е');
const releaseKey = (value: string) => normalized(value)
  .replace(/\s+[-–—]\s+|[()[\]]/g, ' ').replace(/\s+/g, ' ').trim();
const uri = (value: unknown, type: string) => {
  const match = /^(?:spotify:(artist|track|album|playlist):|https:\/\/open\.spotify\.com\/(artist|track|album|playlist)\/)([A-Za-z0-9]{22})(?:\?.*)?$/.exec(string(value));
  return match && (match[1] || match[2]) === type ? match[3] : '';
};

function reference(value: unknown, type: 'artist' | 'track' | 'album'): Reference | undefined {
  const data = row(value);
  const name = string(data.name) || string(data[type]) || string(data.trackName) || string(data.albumName)
    || (type === 'artist' ? string(value) : '');
  const artist = string(data.artist) || string(data.artistName) || string(row(items(data.artists)[0]).name);
  const id = uri(data.uri || data.trackUri || data.albumUri || data.artistUri || value, type);
  if (!name && !id) return;
  return { name, artist, album: string(data.album) || string(data.albumName), id };
}

export function parseSpotifyLibrary(files: unknown[]): SpotifyLibrary {
  const library: SpotifyLibrary = { artists: [], tracks: [], albums: [], playlists: [] };
  const collectionKeys = new Map<string, number>();
  for (const file of files) {
    const data = row(file);
    for (const [field, type] of [['artists', 'artist'], ['tracks', 'track'], ['albums', 'album']] as const) {
      for (const value of items(data[field])) {
        const entry = reference(value, type);
        if (entry) library[field].push(entry);
      }
    }
    for (const playlist of items(data.playlists)) {
      const entry = row(playlist);
      const name = string(entry.name);
      if (!name) continue;
      const sourceId = uri(entry.uri || entry.playlistUri, 'playlist');
      const count = (collectionKeys.get(name) || 0) + 1;
      collectionKeys.set(name, count);
      const tracks = items(entry.items).flatMap(item => {
        const track = reference(row(item).track, 'track');
        return track ? [track] : [];
      });
      library.playlists.push({ name, key: sourceId || `${name}#${count}`, description: string(entry.description), tracks });
    }
  }
  return library;
}

export function countUnsupportedSpotifyRows(files: unknown[]) {
  return files.reduce<number>((total, file) => {
    const data = row(file);
    for (const key of ['episodes', 'shows', 'podcasts', 'audiobooks']) total += items(data[key]).length;
    for (const [field, type] of [['artists','artist'],['tracks','track'],['albums','album']] as const) {
      total += items(data[field]).filter(value => !reference(value, type)).length;
    }
    for (const value of items(data.playlists)) {
      const playlist = row(value);
      if (!string(playlist.name)) total++;
      else total += items(playlist.items).filter(item => !reference(row(item).track, 'track')).length;
    }
    return total;
  }, 0);
}

const identity = (entry: Reference) => entry.id || [entry.name, entry.artist, entry.album].map(normalized).join('|');
const unique = (entries: Reference[]) => [...new Map(entries.map(entry => [identity(entry), entry])).values()];

function singleMatch<T extends { id: string }>(results: T[]) {
  return new Set(results.map(result => result.id)).size === 1 ? results[0] : undefined;
}

async function findArtist(entry: Reference): Promise<Artist | undefined> {
  if (!entry.name) return spotifyArtist(entry);
  const { artists } = await api.search(entry.name, 'artist', 20);
  const numeric = artists.filter(artist => /^\d+$/.test(artist.id));
  const exact = numeric.filter(artist => same(artist.name, entry.name));
  if (exact.length) return singleMatch(exact) || spotifyArtist(entry);
  const key = artistKey(entry.name);
  const aliases = numeric.filter(artist => artistKey(artist.name) === key);
  if (aliases.length) return singleMatch(aliases) || spotifyArtist(entry);
  if (key && key !== normalized(entry.name)) {
    const fallback = await api.search(key, 'artist', 20);
    const match = singleMatch(fallback.artists.filter(artist => /^\d+$/.test(artist.id) && artistKey(artist.name) === key));
    if (match) return match;
  }
  return spotifyArtist(entry);
}

async function spotifyArtist(entry: Reference): Promise<Artist | undefined> {
  if (!entry.id) return;
  const artist = await api.getArtist('sp_' + entry.id).catch(error => {
    if (isTemporaryFailure(error)) throw error;
    return undefined;
  });
  if (artist?.id === 'sp_' + entry.id && (!entry.name || same(artist.name, entry.name))) return artist;
}

function trackMatches(track: Track, entry: Reference) {
  const performer = artistKey(entry.artist);
  return Boolean(performer && entry.name && releaseKey(track.title) === releaseKey(entry.name)
    && (artistKey(track.artist_name) === performer || track.artists?.some(artist => artistKey(artist.name) === performer)));
}

async function findTrack(entry: Reference, findReleases: (name: string) => Promise<Album[]>,
  findRecent: () => Promise<Track[]>): Promise<Track | undefined> {
  if (entry.name && entry.artist) {
    const { tracks } = await api.search(`${entry.artist} ${entry.name}`, 'track', 20);
    const matches = tracks.filter(track => trackMatches(track, entry));
    const albumMatches = entry.album ? matches.filter(track => releaseKey(track.album_title || '') === releaseKey(entry.album)) : [];
    const match = singleMatch(albumMatches.length ? albumMatches : matches);
    if (match) return match;
    if (entry.album) {
      const releases = await findReleases(entry.artist);
      const release = singleMatch(releases.filter(album => releaseKey(album.title) === releaseKey(entry.album)));
      if (release) {
        const album = await api.getAlbum(release.id);
        const recording = singleMatch((album.tracks || []).filter(track => trackMatches(track, entry)));
        if (recording) return recording;
      }
      if (releaseKey(entry.album) === releaseKey(entry.name)) {
        const played = singleMatch((await findRecent()).filter(track => trackMatches(track, entry)));
        if (played && /^\d+$/.test(played.id)) {
          const current = await api.getTrack(played.id).catch(error => {
            if (isTemporaryFailure(error)) throw error;
            return undefined;
          });
          if (current && trackMatches(current, entry) && releaseKey(current.album_title || '') === releaseKey(entry.album)) return current;
        }
      }
    }
  }
  if (entry.id) return api.getTrack('sp_' + entry.id).catch(error => {
    if (isTemporaryFailure(error)) throw error;
    return undefined;
  });
}

async function findAlbum(entry: Reference): Promise<Album | undefined> {
  if (!entry.name || !entry.artist) return;
  const { albums } = await api.search(`${entry.artist} ${entry.name}`, 'album', 20);
  return singleMatch(albums.filter(album => same(album.title, entry.name) && same(album.artist_name, entry.artist)));
}

async function importMarker(key: string, origin: ImportSource) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return (origin === 'spotify' ? 'Импорт Spotify · ' : 'Импорт Яндекс Музыки · ') + Array.from(new Uint8Array(digest).slice(0, 8), byte => byte.toString(16).padStart(2, '0')).join('');
}

let importRunning = false;

class CatalogueTemporarilyUnavailable extends Error {
  constructor(dryRun: boolean) {
    super(dryRun
      ? 'Каталог временно недоступен. В медиатеке ничего не изменилось. Повтори проверку позже.'
      : 'Каталог временно недоступен. Уже перенесённое сохранено. Повтори импорт, когда каталог снова заработает.');
  }
}

function isTemporaryFailure(error: unknown) {
  if (!isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === 429 || status === 502 || status === 503 || status === 504
    || error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK';
}

export async function importSpotifyLibrary(library: SpotifyLibrary, owner: number,
  currentOwner: () => number | undefined, onProgress: (message: string) => void, options: ImportOptions = {}) {
  if (importRunning) throw new Error('Импорт уже выполняется.');
  importRunning = true;
  try {
    return await copyLibrary(library, owner, currentOwner, onProgress, options);
  } catch (error) {
    if (isTemporaryFailure(error)) throw new CatalogueTemporarilyUnavailable(!!options.dryRun);
    throw error;
  } finally {
    importRunning = false;
  }
}

async function copyLibrary(library: SpotifyLibrary, owner: number,
  currentOwner: () => number | undefined, onProgress: (message: string) => void,
  { source = 'spotify', dryRun = false, onCount }: ImportOptions) {
  const checkAccount = () => {
    if (currentOwner() !== owner) throw new Error('Аккаунт Spoty сменился. Импорт остановлен.');
  };
  checkAccount();
  const [followed, favorites, playlists] = await Promise.all([
    api.getMyFollowing(), api.getMyFavorites(), api.getMyPlaylists(),
  ]);
  checkAccount();
  const followingIds = new Set(followed.map(artist => artist.id));
  const favoriteIds = new Set(favorites.map(track => track.id));
  const failures: SpotifyImportFailure[] = [];
  const existing = { artists: 0, tracks: 0, playlists: 0, albums: 0 };
  const result = { artists: 0, tracks: 0, playlists: 0, albums: 0, existing, failures };
  const trackCache = new Map<string, Track | undefined>();
  const artistsByName = new Map<string, Artist | undefined>();
  const albumsByArtist = new Map<string, Album[]>();
  let recent: Track[] | undefined;
  let processed=0;
  const total=unique(library.tracks).length+unique(library.artists).length+unique(library.albums).length+
    library.playlists.reduce((n,list)=>n+1+unique(list.tracks).length,0);
  onCount?.(0,total);
  const attempt = async (kind: SpotifyImportFailure['kind'], label: string, spotifyId: string, action: () => Promise<void>) => {
    checkAccount();
    onProgress(`Обрабатываем «${label}»…`);
    try { await action(); } catch (error) {
      if (error instanceof CatalogueTemporarilyUnavailable || isTemporaryFailure(error)) throw error;
      failures.push({ label, kind, spotifyId });
    }
    checkAccount();
    onCount?.(++processed,total);
  };
  const queryCatalogue = async <T>(query: () => Promise<T>): Promise<T> => {
    const request = async (mayRetry: boolean): Promise<T> => {
      checkAccount();
      try {
        return await query();
      } catch (error) {
        if (!isTemporaryFailure(error)) throw error;
        if (!mayRetry) throw new CatalogueTemporarilyUnavailable(dryRun);
        const retryAfter = isAxiosError(error) ? Number(error.response?.headers['retry-after']) : NaN;
        const seconds = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) : 3;
        onProgress('Каталог временно недоступен. Повторяем запрос…');
        await new Promise(resolve => setTimeout(resolve, seconds * 1000));
        return request(false);
      }
    };
    return request(true);
  };
  const resolveArtist = async (entry: Reference) => {
    const key = artistKey(entry.name);
    if (!artistsByName.has(key)) {
      const followedMatch = singleMatch(followed.filter(artist => /^\d+$/.test(artist.id) && artistKey(artist.name) === key));
      artistsByName.set(key, followedMatch || await findArtist(entry));
    }
    return artistsByName.get(key);
  };
  const findReleases = async (name: string) => {
    const artist = await resolveArtist({ name, id: '', artist: '', album: '' });
    if (!artist || !/^\d+$/.test(artist.id)) return [];
    if (!albumsByArtist.has(artist.id)) albumsByArtist.set(artist.id, await api.getArtistAlbums(artist.id));
    return albumsByArtist.get(artist.id)!;
  };
  const findRecent = async () => {
    recent ??= await api.getMyHistory();
    return recent;
  };
  const resolveTrack = async (entry: Reference) => {
    const key = identity(entry);
    if (!trackCache.has(key)) trackCache.set(key, await queryCatalogue(async () => {
      if(source==='spotify' && approved.has(entry.id)){
        const recording=await approvedRecording(entry.id,favorites);
        if(recording)return recording;
      }
      return findTrack(entry,findReleases,findRecent);
    }));
    return trackCache.get(key);
  };
  const saveCollection = async (name: string, key: string, description: string, tracks: Track[], kind: 'playlists' | 'albums') => {
    checkAccount();
    const marker = await importMarker(key, source);
    checkAccount();
    let playlist = playlists.find(item => item.description?.split('\n', 1)[0] === marker && item.is_owner !== false);
    if (playlist) existing[kind]++;
    if (dryRun) return;
    const present = new Set<string>();
    if (playlist) {
      const current = await queryCatalogue(() => api.getPlaylist(playlist!.id));
      for (const track of current.tracks ?? []) present.add(track.id);
    }
    if (!playlist) {
      playlist = await api.createPlaylist(name.slice(0, 200), `${marker}\n${description}`.trim().slice(0, 500), false);
      playlists.push({ ...playlist, description: marker });
    }
    const uniqueTracks = [...new Map(tracks.map(track => [track.id, track])).values()].filter(track => !present.has(track.id));
    for (let offset = 0; offset < uniqueTracks.length; offset += 100) {
      checkAccount();
      await api.addBatchTracksToPlaylist(playlist.id, uniqueTracks.slice(offset, offset + 100));
    }
  };

  for (const entry of unique(library.artists)) await attempt('artist', entry.name || entry.id, entry.id, async () => {
    const artist = await queryCatalogue(() => resolveArtist(entry));
    if (!artist) throw new Error('Artist unavailable or ambiguous');
    checkAccount();
    if (followingIds.has(artist.id)) existing.artists++;
    else {
      if (!dryRun) await api.followArtist(artist.id);
      followingIds.add(artist.id);
    }
    result.artists++;
  });
  for (const entry of unique(library.tracks)) await attempt('track', entry.name || entry.id, entry.id, async () => {
    const saved = singleMatch(favorites.filter(track => trackMatches(track, entry)
      && (!entry.album || (track.album_title ? releaseKey(track.album_title) === releaseKey(entry.album)
        : releaseKey(entry.album) === releaseKey(entry.name)))));
    const track = saved || await resolveTrack(entry);
    if (!track) throw new Error('Track unavailable');
    checkAccount();
    if (favoriteIds.has(track.id)) existing.tracks++;
    else {
      if (!dryRun) await api.addFavorite(track);
      favoriteIds.add(track.id);
    }
    result.tracks++;
  });
  for (const entry of library.playlists) await attempt('playlist', entry.name, entry.key, async () => {
    const tracks: Track[] = [];
    for (const reference of unique(entry.tracks)) await attempt('track', `${entry.name} · ${reference.name || reference.id}`, reference.id, async () => {
      const track = await resolveTrack(reference);
      if (!track) throw new Error('Track unavailable');
      tracks.push(track);
    });
    if (entry.tracks.length && !tracks.length) throw new Error('No matched tracks');
    await saveCollection(entry.name, 'playlist:' + entry.key, entry.description, tracks, 'playlists');
    result.playlists++;
  });
  for (const entry of unique(library.albums)) await attempt('album', entry.name || entry.id, entry.id, async () => {
    const album = await queryCatalogue(() => findAlbum(entry));
    if (!album) throw new Error('Album unavailable or ambiguous');
    const details = await queryCatalogue(() => api.getAlbum(album.id));
    if (!details.tracks?.length) throw new Error('Album has no tracks');
    await saveCollection(album.title, 'album:' + identity(entry), album.artist_name, details.tracks, 'albums');
    result.albums++;
  });
  return result;
}
