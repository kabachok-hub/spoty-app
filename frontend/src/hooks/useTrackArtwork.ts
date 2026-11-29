import { useEffect, type SyntheticEvent } from 'react';
import { apiClient } from '../api/client';
import type { Track } from '../api/types';
import { usePlayerStore } from '../store/playerStore';

export function showArtworkFallback(event: SyntheticEvent<HTMLImageElement>) {
  const image = event.currentTarget;
  const fallback = new URL('/placeholder.png', window.location.href).href;
  if (image.src !== fallback) image.src = fallback;
}

export function useTrackArtwork() {
  const id = usePlayerStore(state => state.currentTrack?.id);
  const cover = usePlayerStore(state => state.currentTrack?.cover_url);
  useEffect(() => {
    if (!id || cover || !/^(?:\d+|sp_[A-Za-z0-9]{22})$/.test(id)) return;
    const controller = new AbortController();
    void apiClient.get<Track>(`/search/tracks/${id}`, { signal: controller.signal, timeout: 8000 })
      .then(({ data }) => {
        if (controller.signal.aborted || String(data.id) !== id || !data.cover_url) return;
        usePlayerStore.setState(state => {
          if (state.currentTrack?.id !== id) return state;
          const withArtwork = (track: Track) => ({
            ...track,
            cover_url: track.cover_url || data.cover_url,
            artist_picture: track.artist_picture || data.artist_picture,
          });
          return {
            currentTrack: withArtwork(state.currentTrack),
            queue: state.queue.map(track => track.id === id ? withArtwork(track) : track),
          };
        });
      }).catch(() => { /* Art is optional and the local placeholder remains visible. */ });
    return () => controller.abort();
  }, [id, cover]);
}
