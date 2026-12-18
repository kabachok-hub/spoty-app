import { useEffect } from 'react';
import type { Track } from '../api/types';
import { api } from '../api/client';
import { useNavigationStore } from '../store/navigationStore';
import { usePlayerStore } from '../store/playerStore';
import { useUserStore } from '../store/userStore';
import { isHostHidden } from './nativeBridge';

const prepared = new Map<string, number>();
let budget = { started: 0, count: 0 };
const mixStarts = new Map<string, number>();

export function canWarm() {
  const connection = (navigator as any).connection;
  return !isHostHidden() && document.visibilityState === 'visible' && navigator.onLine !== false
    && !connection?.saveData && !/(^|-)2g$/.test(connection?.effectiveType || '');
}

export function warmVisibleTracks(tracks: Track[]) {
  if (!canWarm()) return;
  const player = usePlayerStore.getState();
  if (player.currentTrack && player.isPlaying && player.currentTime < 3) return;
  const now = Date.now();
  if (now - budget.started >= 60000) budget = { started: now, count: 0 };
  // Only two suggestions per settled view, four preparations per minute overall.
  for (const track of tracks.slice(0, 2)) {
    if (budget.count >= 4 || !track?.id || track.id === usePlayerStore.getState().currentTrack?.id) continue;
    const key = `${track.id}:${track.duration}`;
    if (now - (prepared.get(key) || 0) < 10 * 60000) continue;
    prepared.set(key, now); budget.count++;
    if (prepared.size > 100) prepared.delete(prepared.keys().next().value!);
    void api.preloadTrack(track.id, `${track.artist_name} - ${track.title}`, track.duration).catch(() => {});
  }
}

export async function warmMixStart(mix: { id: string; query?: string }) {
  const owner = useUserStore.getState().user?.telegram_id;
  const now = Date.now();
  if (!owner || owner === 999999999 || !mix.query || !canWarm()) return;
  const key = JSON.stringify([owner, mix.id, mix.query]);
  for (const [id, started] of mixStarts) {
    if (now - started >= 45000) mixStarts.delete(id);
  }
  if (mixStarts.has(key) || mixStarts.size >= 4) return;
  const player = usePlayerStore.getState();
  if (player.isPlaying && player.currentTime < 3) return;
  mixStarts.set(key, now);
  const intent = usePlayerStore.getState().playbackIntent;
  try {
    const tracks = await api.getMixTracks(mix.query, 50, false, mix.id);
    if (owner === useUserStore.getState().user?.telegram_id && intent === usePlayerStore.getState().playbackIntent) {
      warmVisibleTracks(tracks.slice(0, 1));
    }
  } catch { mixStarts.delete(key); }
}
/** Prepare likely first selections without competing with an audio startup. */
export function useBrowseWarmup(tracks: Track[], tab: 'home' | 'search', enabled = true) {
  const view = useNavigationStore(s => s.currentView);
  useEffect(() => {
    if (!enabled || view.type !== 'tab' || view.tab !== tab || !tracks.length) return;
    const timer = setTimeout(() => warmVisibleTracks(tracks), 1200);
    return () => clearTimeout(timer);
  }, [tracks, view, tab, enabled]);
}
