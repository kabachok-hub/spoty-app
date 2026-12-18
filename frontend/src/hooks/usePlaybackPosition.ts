import { useEffect } from 'react';
import { apiClient } from '../api/client';
import type { Track } from '../api/types';
import { usePlayerStore } from '../store/playerStore';
import { useUserStore } from '../store/userStore';

type Position = { revision: number; track?: Track; seconds?: number };
const endpoint = '/me/history/position';

export function usePlaybackPosition(owner?: number) {
  useEffect(() => {
    if (!owner || owner === 999999999) return;
    const key = 'spoty_position_revision_' + owner;
    const controller = new AbortController();
    const options = { signal: controller.signal, timeout: 8000 };
    let revision: number | undefined;
    let saving = false;
    let reading = false;
    let active = usePlayerStore.getState().isPlaying;
    const current = () => !controller.signal.aborted && useUserStore.getState().user?.telegram_id === owner;
    function remember(value: number) {
      revision = value;
      try { localStorage.setItem(key, String(value)); } catch {}
    }

    async function read() {
      if (!current() || saving || reading) return;
      const before = usePlayerStore.getState();
      if (before.isPlaying && revision !== undefined) return;
      reading = true;
      try {
        const { data } = await apiClient.get<Position>(endpoint, options);
        if (!current()) return;
        const state = usePlayerStore.getState();
        let seen = revision;
        try { seen ??= Number(localStorage.getItem(key)); } catch {}
        remember(data.revision);
        if (state.isPlaying || before.isPlaying || state.playbackIntent !== before.playbackIntent ||
            data.revision <= (seen || 0) || !data.track || !data.seconds ||
            data.seconds >= data.track.duration - 3 || state.playbackError) return;
        const track = data.track;
        if (track.id.startsWith('sc_') && localStorage.getItem('spoty_sc_search') === 'false') return;
        if (state.currentTrack?.id === track.id) {
          state.seek(data.seconds);
          return;
        }
        // Keep the local queue intact when switching devices.
        const index = state.queue.findIndex(item => item.id === track.id);
        usePlayerStore.setState({
          currentTrack: index < 0 ? track : state.queue[index],
          queue: index < 0 ? [track, ...state.queue] : state.queue,
          queueIndex: Math.max(0, index), activeMix: null, activeContextUri: null,
          currentTime: data.seconds, duration: track.duration, seekTarget: data.seconds,
          recoveryPosition: null, playToken: Date.now(), isPlaying: false,
        });
      } catch { /* Offline playback keeps its local position. */ }
      finally { reading = false; }
    }

    async function save() {
      if (!current() || !active || saving || reading) return;
      if (revision === undefined) { await read(); return; }
      const state = usePlayerStore.getState();
      const track = state.currentTrack;
      if (!track?.duration || state.playbackError || state.currentTime < 1) return;
      const seconds = Math.min(Math.floor(state.currentTime), Math.floor(track.duration));
      saving = true;
      try {
        const response = await apiClient.put<Position>(endpoint, { track, seconds, revision }, options);
        if (current()) remember(response.data.revision);
      } catch (error) {
        if ((error as { response?: { status: number } }).response?.status === 409) {
          // A newer session owns the position until the next local play.
          active = false;
          revision = undefined;
        }
      } finally { saving = false; }
    }

    const unsubscribe = usePlayerStore.subscribe((state, previous) => {
      if (state.isPlaying && !previous.isPlaying) {
        active = true;
        if (revision === undefined) void read();
      }
      if (!state.isPlaying && previous.isPlaying) {
        void save();
        active = false;
      }
    });
    const visibility = () => {
      if (document.hidden) void save();
      else if (!usePlayerStore.getState().isPlaying) void read();
    };
    void read();
    const timer = window.setInterval(() => void save(), 15000);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', save);
    return () => {
      controller.abort();
      unsubscribe();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', save);
    };
  }, [owner]);
}
