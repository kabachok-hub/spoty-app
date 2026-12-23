import type { Playlist } from './types';

// Memory only. Never persist private track lists or reuse them across accounts.
type Entry = { value: Playlist; at: number };
const stored = new Map<string, Entry>();
const pending = new Map<string, Promise<Playlist>>();
const key = (owner: number, id: string) => owner + ':' + id;
const MAX_AGE = 5 * 60_000;

export function snapshot(owner: number, id: string) {
  const k = key(owner, id);
  const entry = stored.get(k);
  if (!entry || !owner) return;
  if (Date.now() - entry.at >= MAX_AGE) {
    stored.delete(k);
    return;
  }
  stored.delete(k);
  stored.set(k, entry);
  return entry.value;
}

export function forgetPlaylist(id: string) {
  for (const map of [stored, pending]) {
    for (const k of map.keys()) if (k.slice(k.indexOf(':') + 1) === id) map.delete(k);
  }
}

export function loadPlaylist(owner: number, id: string, fetch: () => Promise<Playlist>) {
  const k = key(owner, id);
  const inFlight = pending.get(k);
  if (inFlight) return inFlight;
  const job = Promise.resolve().then(fetch).then(value => {
    if (pending.get(k) !== job) throw new Error('Playlist changed');
    stored.delete(k);
    if (owner && (value.is_owner || value.is_public || /^\d+$/.test(id)) && (value.tracks?.length || 0) <= 500) {
      stored.set(k, { value, at: Date.now() });
      while (stored.size > 12) stored.delete(stored.keys().next().value!);
    }
    return value;
  }).catch(error => {
    if (pending.get(k) === job && [401,403,404].includes(error?.response?.status)) stored.delete(k);
    throw error;
  }).finally(() => {
    if (pending.get(k) === job) pending.delete(k);
  });
  pending.set(k, job);
  return job;
}

