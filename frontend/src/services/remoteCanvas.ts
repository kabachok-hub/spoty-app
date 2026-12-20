import { apiClient } from '../api/client';

const MAX = 8 * 1024 * 1024, BUDGET = 16 * 1024 * 1024;
const cache = new Map<string, { blob?: Blob; until: number }>();
let bytes = 0, account: number | undefined;

type RequestEntry = { controller: AbortController; result: Promise<Blob | undefined>; readers: number };
const pending = new Map<string, RequestEntry>();

export function clearRemoteCanvas(owner?: number) {
  if (account !== owner) {
    for (const item of pending.values()) item.controller.abort();
    pending.clear(); cache.clear(); bytes = 0; account = owner;
  }
}

/** Account-scoped, memory-only media cache; no Spotify credential in the renderer. */
export async function remoteCanvas(owner: number, trackId: string, signal: AbortSignal): Promise<Blob | undefined> {
  if (signal.aborted) return;
  clearRemoteCanvas(owner);
  if (!/^(?:[0-9]{1,20}|sp_[A-Za-z0-9]{22})$/.test(trackId)) return;
  const previous = cache.get(trackId);
  if (previous && previous.until > Date.now()) {
    cache.delete(trackId); cache.set(trackId, previous); return previous.blob;
  }
  let entry = pending.get(trackId);
  if (!entry) {
    const controller = new AbortController();
    const result = download(owner, trackId, controller.signal).finally(() => {
      if (pending.get(trackId)?.controller === controller) pending.delete(trackId);
    });
    entry = { controller, result, readers: 0 };
    pending.set(trackId, entry);
  }
  const task = entry;
  task.readers++;
  // Allow the other player surface or the promoted next track to take over.
  const release = () => {
    if (--task.readers === 0) setTimeout(() => {
      if (!task.readers && pending.get(trackId) === task) {
        pending.delete(trackId);
        task.controller.abort();
      }
    }, 180);
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    const blob = await task.result;
    if (!signal.aborted && owner === account) return blob;
  } finally {
    signal.removeEventListener('abort', release);
    if (!signal.aborted) release();
  }
}

export function canvasRetryDelay(trackId: string) {
  const hit = cache.get(trackId);
  return hit && !hit.blob ? Math.max(0, hit.until - Date.now()) : 2500;
}

async function download(owner: number, trackId: string, signal: AbortSignal) {
  let blob: Blob | undefined;
  let missMs = 2500;
  try {
    const response = await apiClient.get<Blob>(`/canvas/${encodeURIComponent(trackId)}/video`, {
      responseType: 'blob', timeout: 28000, signal,
    });
    if (response.status === 204) missMs = 61000;
    if (response.status === 200 && response.data.size > 0 && response.data.size <= MAX && response.data.type === 'video/mp4') blob = response.data;
  } catch (error) {
    const status = (error as {response?: {status?: number}} | null)?.response?.status;
    if (status === 429 || status === 404 || status === 403 || status === 400) missMs = 61000;
  }
  if (signal.aborted || account !== owner) return;
  bytes -= cache.get(trackId)?.blob?.size || 0;
  cache.delete(trackId);
  cache.set(trackId, { blob, until: Date.now() + (blob ? 300000 : missMs) });
  bytes += blob?.size || 0;
  while (cache.size > 64 || bytes > BUDGET) {
    const key = cache.keys().next().value as string;
    bytes -= cache.get(key)?.blob?.size || 0; cache.delete(key);
  }
  return blob;
}
