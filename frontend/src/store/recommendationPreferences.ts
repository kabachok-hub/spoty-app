import type { Track } from '../api/types';

export const artistKey = (value: string) => (value || '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export const trackSignature = (track: Pick<Track, 'artist_name' | 'title'>): string =>
  artistKey(track.artist_name) + '|' + artistKey(track.title);

let hiddenIds = new Set<string>();
let hiddenKeys = new Set<string>();
export function syncHiddenTracks(tracks: Track[]) {
  hiddenIds = new Set(tracks.map(t => t.id));
  hiddenKeys = new Set(tracks.map(trackSignature));
}
export const isHiddenTrack = (track: Track): boolean => hiddenIds.has(track.id) || hiddenKeys.has(trackSignature(track));
export type MixArtist = { id: string; name: string; everywhere?: boolean };
let mutedArtists: MixArtist[] = [];
const artistStoreKey = (owner: number) => 'spoty:mix-artists:v1:' + owner;
export function loadMutedArtists(owner: number): MixArtist[] {
  mutedArtists = [];
  try {
    const rows = JSON.parse(localStorage.getItem(artistStoreKey(owner)) || '[]');
    if (Array.isArray(rows)) mutedArtists = rows.filter(a => typeof a?.id === 'string' && typeof a?.name === 'string' && a.name.trim());
  } catch { /* Storage is optional. */ }
  return mutedArtists;
}
const sameArtist = (a: MixArtist, b: MixArtist) => a.id && b.id ? a.id === b.id : artistKey(a.name) === artistKey(b.name);
export const hasMutedArtist = (rows: MixArtist[], artist: MixArtist) => rows.some(a => sameArtist(a, artist));
export function changeMutedArtist(owner: number, artist: MixArtist) {
  const previous = mutedArtists.find(a => sameArtist(a, artist));
  const next = mutedArtists.filter(a => !sameArtist(a, artist));
  if (!previous || (artist.everywhere && !previous.everywhere)) next.push(artist);
  localStorage.setItem(artistStoreKey(owner), JSON.stringify(next));
  mutedArtists = next;
  return next;
}
// A mix-only mute still allows manual playback. Global hides also apply to collaborations.
type Credit = { id?: string; canonical_id?: string; name: string };
type Recording = { artist_id?: string; artist_name: string; artists?: Credit[] };
export function artistVisibility(rows: MixArtist[]) {
  const hidden = rows.filter(a => a.everywhere);
  const artist = (a: Credit) => !hidden.some(b => {
    if (b.id && (a.id === b.id || a.canonical_id === b.id)) return true;
    if (a.id && b.id && /^\d+$/.test(a.id) && /^\d+$/.test(b.id)) return false;
    return artistKey(a.name) === artistKey(b.name);
  });
  const recording = (t: Recording) => {
    if (!hidden.length) return true;
    if (t.artists?.some(a => !artist(a))) return false;
    if (!artist({id:t.artist_id,name:t.artist_name})) return false;
    if (t.artists?.length) return true;
    const names = (t.artist_name || '').split(/\s*(?:,|;|\s&\s|\sfeat\.?\s|\sft\.?\s|\s×\s)\s*/i);
    return names.length < 2 || names.every((name,i) => artist({name,id:i ? undefined : t.artist_id}));
  };
  const mix = (item: {query?: string; title?: string; subtitle?: string}) => {
    if (!hidden.length) return true;
    const names = [item.query?.replace(/^cluster:/,''),item.title?.replace(/:\s*(микс|mix)$/i,''),item.subtitle];
    return names.every(text => !text || text.split(/[|,]/).every(name => artist({name:name.replace(/\s+(и другие|и другие исполнители|and more)$/i,'')})));
  };
  return {artist,recording,mix};
}
export function artistBlocked(track: Track) {
  return mutedArtists.some(a => a.everywhere) && !artistVisibility(mutedArtists).recording(track);
}
export function excludedFromMix(track: Track) {
  if (artistBlocked(track)) return true;
  if (isHiddenTrack(track)) return true;
  const artists = track.artists?.length ? track.artists : [{ id: track.artist_id || '', name: track.artist_name }];
  return artists.some(a => hasMutedArtist(mutedArtists, a));
}
export const isAutomaticMix = (mix?: { type?: string } | null): boolean => Boolean(mix && !['album', 'playlist', 'liked_songs'].includes(mix.type || 'mix'));
