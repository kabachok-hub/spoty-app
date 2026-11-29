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
export type MixArtist = { id: string; name: string };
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
  const next = hasMutedArtist(mutedArtists, artist) ? mutedArtists.filter(a => !sameArtist(a, artist)) : [...mutedArtists, artist];
  localStorage.setItem(artistStoreKey(owner), JSON.stringify(next));
  mutedArtists = next;
  return next;
}
export function excludedFromMix(track: Track) {
  if (isHiddenTrack(track)) return true;
  const artists = track.artists?.length ? track.artists : [{ id: track.artist_id || '', name: track.artist_name }];
  return artists.some(a => hasMutedArtist(mutedArtists, a));
}
export const isAutomaticMix = (mix?: { type?: string } | null): boolean => Boolean(mix && !['album', 'playlist', 'liked_songs'].includes(mix.type || 'mix'));
