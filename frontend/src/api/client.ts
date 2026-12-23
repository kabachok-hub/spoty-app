import { forgetPlaylist } from './playlistSnapshot';
import axios from 'axios';
import { useMixTuning } from '../store/mixTuning';
import { useUserStore } from '../store/userStore';
import { readAuthToken } from '../platform/authStorage';
import { recordingVersion } from '../hooks/recordingVersions';
import { excludedFromMix } from '../store/recommendationPreferences';
import { Track, Artist, Album, Playlist, User, SearchResults, ChartsData, AdminStats, AdminUserItem, SyncRequestResponse, SyncCheckResponse, UserStats, RecentContextItem } from './types';

const API_BASE = (import.meta.env.VITE_API_URL || '') + '/api/v1';
const mixRequests = new Map<string, { tracks: Promise<{ rows: Track[]; prepared?: string }>; expires: number }>();
const isSoundcloudEnabled = (): boolean => {
  try { return localStorage.getItem('spoty_sc_search') !== 'false'; } catch { return true; }
};
const getExplicitMode = (): 'allow' | 'prefer_clean' | 'block' => {
  try {
    const saved = localStorage.getItem('spoty_explicit_mode');
    if (saved === 'prefer_clean' || saved === 'block') return saved;
  } catch {}
  return 'allow';
};
if (typeof window !== 'undefined') {
  window.addEventListener('spoty:soundcloud-changed', () => { mixRequests.clear(); });
  window.addEventListener('spoty:explicit-changed', () => { mixRequests.clear(); });
}

export const apiClient = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Interceptor to inject Telegram InitData and persistent Auth Token
apiClient.interceptors.request.use(async (config) => {
  if (config.method === 'get' && !config.timeout) config.timeout = 30000;
  if (import.meta.env.VITE_SPOTY_LAB==='1' && config.url?.startsWith('/auth/customization') && config.method!=='get') {
    throw new axios.AxiosError('Spoty Lab · настройки только на этом устройстве','LAB_LOCAL',config);
  }
  const tg = (window as any).Telegram?.WebApp;
  if (tg && tg.initData) {
    config.headers['X-Telegram-Init-Data'] = tg.initData;
  }
  const token = await readAuthToken();
  if (!token && !tg?.initData && config.url === '/auth/me' && !import.meta.env.DEV) {
    throw new axios.AxiosError('Guest session', 'GUEST', config);
  }
  if (token) {
    config.headers['Authorization'] = `Bearer ${token}`;
    config.headers['X-Auth-Token'] = token;
  }
  return config;
});

export const api = {
  playbackLoad: async (signal: AbortSignal): Promise<number> => {
    const { data } = await apiClient.get('/stream/queue-load', { timeout: 3000, signal });
    return Number.isSafeInteger(data?.pending) ? Math.min(20, Math.max(0, data.pending)) : 0;
  },
  // Auth
  authTelegram: async (initData: string): Promise<User> => {
    const res = await apiClient.post<User>('/auth/telegram', { init_data: initData });
    return res.data;
  },
  getMe: async (): Promise<User> => {
    const res = await apiClient.get<User>('/auth/me');
    return res.data;
  },
  getCustomization: async (): Promise<{ customization: any; updated_at: number }> => {
    const res = await apiClient.get('/auth/customization');
    return res.data;
  },
  saveCustomization: async (customization: any): Promise<{ customization: any; updated_at: number }> => {
    if(import.meta.env.VITE_SPOTY_LAB==='1') return {customization,updated_at:0};
    const res = await apiClient.put('/auth/customization', { customization });
    return res.data;
  },
  checkCustomization: async (since: number): Promise<{ changed: boolean; customization?: any; updated_at: number }> => {
    const res = await apiClient.get('/auth/customization/check', { params: { since } });
    return res.data;
  },

  // Charts & Search
  getCharts: async (): Promise<ChartsData> => {
    const res = await apiClient.get<ChartsData>('/search/charts');
    return res.data;
  },
  search: async (q: string, type: string = 'all', limit: number = 25, sc: boolean = isSoundcloudEnabled(), explicitMode: 'allow' | 'prefer_clean' | 'block' = getExplicitMode()): Promise<SearchResults> => {
    const params: Record<string, string | number | boolean> = { q, type, limit, sc };
    if (explicitMode !== 'allow') params.explicit_mode = explicitMode;
    const res = await apiClient.get<SearchResults>('/search', { params });
    return res.data;
  },
  getTrack: async (id: string): Promise<Track> => {
    const res = await apiClient.get<Track>(`/search/tracks/${id}`);
    return res.data;
  },
  getAlbum: async (id: string): Promise<Album> => {
    const res = await apiClient.get<Album>(`/search/albums/${id}`);
    return res.data;
  },
  getExternalPlaylist: async (id: string): Promise<Playlist> => {
    const res = await apiClient.get<Playlist>(`/search/playlists/${id}`);
    return res.data;
  },
  getMixTracks: async (query: string, limit = 50, forceRefresh = false, mixId?: string,
    prepareFallback?: (tracks: Track[]) => void, sc = isSoundcloudEnabled()): Promise<Track[]> => {
    const { novelty, diversity } = useMixTuning.getState();
    const owner = useUserStore.getState().user?.telegram_id;
    const explicitMode = getExplicitMode();
    const key = JSON.stringify([owner, query, mixId, limit, novelty, diversity, sc, explicitMode]);
    const cached = mixRequests.get(key);
    const visibleTracks = ({ rows, prepared }: { rows: Track[]; prepared?: string }) => {
      const visible = rows.filter(track => !excludedFromMix(track) && (sc || !track.id.startsWith('sc_')));
      if (visible.length && visible[0].id !== prepared) prepareFallback?.(visible.slice(0, 1));
      return visible;
    };
    if (!forceRefresh && cached && cached.expires > Date.now()) return visibleTracks(await cached.tracks);
    const tracks = apiClient.get<Track[]>('/recommendations/mix/tracks', {
      params: { q: query, limit, force_refresh: forceRefresh, novelty, diversity, sc,
        ...(explicitMode !== 'allow' ? { explicit_mode: explicitMode } : {}),
        ...(mixId ? { mix_id: mixId } : {}), ...(prepareFallback ? { prepare_first: true } : {}) },
    }).then(response => ({ rows: response.data, prepared: response.headers['x-spoty-prepared-track'] }));
    const entry = { tracks, expires: Date.now() + 90000 };
    if (owner && owner !== 999999999) {
      mixRequests.delete(key);
      mixRequests.set(key, entry);
      if (mixRequests.size > 12) mixRequests.delete(mixRequests.keys().next().value!);
    }
    try {
      const result = await tracks;
      if (result.rows.length) entry.expires = Date.now() + 60000;
      else if (mixRequests.get(key) === entry) mixRequests.delete(key);
      return visibleTracks(result);
    } catch (error) {
      if (mixRequests.get(key) === entry) mixRequests.delete(key);
      throw error;
    }
  },
  invalidateMixTracks: () => mixRequests.clear(),

  // Streaming
  getStreamUrl: (
    trackId: string,
    query?: string,
    duration?: number,
    nextTrack?: { id: string; query?: string; duration?: number },
    early = false
  ): string => {
    const params = new URLSearchParams({ track_id: trackId, recording_version: String(recordingVersion(trackId)) });
    if (query) params.append('q', query);
    if (duration && duration > 0) params.append('duration', String(duration));
    if (early) params.set('early', 'true');
    if (nextTrack && nextTrack.id && nextTrack.id !== trackId) {
      params.append('next_track_id', nextTrack.id);
      if (nextTrack.query) params.append('next_q', nextTrack.query);
      if (nextTrack.duration && nextTrack.duration > 0) {
        params.append('next_duration', String(nextTrack.duration));
      }
    }
    if (typeof window !== 'undefined' && window.SpotyDesktop && window.location.protocol === 'spoty:') {
      return 'spoty://app/local-audio?' + params.toString();
    }
    return `${API_BASE}/stream?${params.toString()}`;
  },
  preloadTrack: async (trackId: string, query?: string, duration?: number): Promise<void> => {
    try {
      // Electron uses the single standby deck, including disk hits.
      if (typeof window !== 'undefined' && window.SpotyDesktop) return;
      const params = new URLSearchParams({ track_id: trackId });
      if (query) params.append('q', query);
      if (duration && duration > 0) params.append('duration', String(duration));
      await apiClient.post(`/stream/preload?${params.toString()}`);
    } catch (e) {}
  },
  getContinuousStreamUrl: (trackId: string, queueIds: string[] = []): string => {
    const params = new URLSearchParams({ track_id: trackId });
    if (queueIds.length > 0) {
      params.append('queue', queueIds.slice(0, 15).join(','));
    }
    return `${API_BASE}/stream/continuous?${params.toString()}`;
  },
  refreshTrack: async (trackId: string, artist?: string, title?: string, duration?: number): Promise<{ status: string; message: string }> => {
    const params = new URLSearchParams();
    if (artist) params.append('artist', artist);
    if (title) params.append('title', title);
    if (duration && duration > 0) params.append('duration', String(duration));
    const res = await apiClient.post<{ status: string; message: string }>(`/tracks/${trackId}/refresh?${params.toString()}`);
    return res.data;
  },

  // Artists
  getArtist: async (id: string): Promise<Artist> => {
    const res = await apiClient.get<Artist>(`/artists/${id}`);
    return res.data;
  },
  getDirectAudio: async (trackId: string, query: string, duration: number, signal?: AbortSignal): Promise<string | null> => {
    try {
      const res = await apiClient.get<{ sources?: Array<{ url?: string }> }>('/stream/direct', {
        params: { track_id: trackId, q: query, duration: Math.round(duration) },
        timeout: 1200,
        signal,
      });
      const url = res.data?.sources?.[0]?.url;
      if (typeof url === 'string' && /^https:\/\/(?:ru-cdn[0-9]{1,2}\.drivemusic\.me\/dl\/online\/|cdn[0-9]{1,3}\.deliciousoranges\.com\/s[0-9]+\/get\/music\/)[^?#\\\s]+\.mp3$/.test(url)) {
        return url;
      }
      return null;
    } catch {
      return null;
    }
  },
  getArtistTopTracks: async (id: string, explicitMode: 'allow' | 'prefer_clean' | 'block' = getExplicitMode()): Promise<Track[]> => {
    const res = await apiClient.get<Track[]>(`/artists/${id}/top-tracks`, {
      params: explicitMode !== 'allow' ? { explicit_mode: explicitMode } : undefined,
    });
    return res.data;
  },
  getArtistAlbums: async (id: string): Promise<Album[]> => {
    const res = await apiClient.get<Album[]>(`/artists/${id}/albums`);
    return res.data;
  },
  getArtistSoundCloudTracks: async (id: string, sc = isSoundcloudEnabled(), limit = 30): Promise<Track[]> => {
    if (!sc) return [];
    const res = await apiClient.get<Track[]>(`/artists/${id}/soundcloud-tracks`, { params: { sc, limit } });
    return res.data;
  },
  followArtist: async (id: string): Promise<{ status: string; is_following: boolean }> => {
    const res = await apiClient.post(`/artists/${id}/follow`);
    return res.data;
  },
  unfollowArtist: async (id: string): Promise<{ status: string; is_following: boolean }> => {
    const res = await apiClient.delete(`/artists/${id}/follow`);
    return res.data;
  },
  getMyFollowing: async (): Promise<Artist[]> => {
    const res = await apiClient.get<Artist[]>('/me/following');
    return res.data;
  },

  // Playlists
  getMyPlaylists: async (): Promise<Playlist[]> => {
    const res = await apiClient.get<Playlist[]>('/playlists');
    return res.data;
  },
  getPlaylist: async (id: string): Promise<Playlist> => {
    const res = await apiClient.get<Playlist>(`/playlists/${id}`);
    return res.data;
  },
  createPlaylist: async (title: string, description?: string, isPublic = true): Promise<Playlist> => {
    const res = await apiClient.post<Playlist>('/playlists', { title, description, is_public: isPublic });
    return res.data;
  },
  deletePlaylist: async (id: string): Promise<void> => {
    await apiClient.delete(`/playlists/${id}`);
    forgetPlaylist(id);
  },
  addTrackToPlaylist: async (playlistId: string, track: Track): Promise<void> => {
    await apiClient.post(`/playlists/${playlistId}/tracks`, {
      track_id: track.id,
      title: track.title,
      artist_name: track.artist_name,
      cover_url: track.cover_url,
      duration: track.duration,
    });
    forgetPlaylist(playlistId);
  },
  addBatchTracksToPlaylist: async (
    playlistId: string,
    tracks: Track[]
  ): Promise<{ added_count: number; total_count: number }> => {
    const res = await apiClient.post<{ status: string; added_count: number; total_count: number }>(
      `/playlists/${playlistId}/batch-tracks`,
      {
        tracks: tracks.map((t) => ({
          track_id: t.id,
          title: t.title,
          artist_name: t.artist_name,
          cover_url: t.cover_url,
          duration: t.duration || 0,
        })),
      }
    );
    forgetPlaylist(playlistId);
    return res.data;
  },
  downloadTrack: (track: Track): void => {
    const q = `${track.artist_name} - ${track.title}`;
    const url = `${API_BASE}/stream?track_id=${encodeURIComponent(track.id)}&q=${encodeURIComponent(q)}&download=1`;
    if (window.SpotyDesktop && window.location.protocol === 'spoty:') {
      const source = api.getStreamUrl(track.id, q, track.duration);
      void fetch(source, { credentials: 'omit' }).then(async response => {
        const size = Number(response.headers.get('content-length'));
        if (!response.ok || !size || size > 32 * 1024 * 1024) throw Error('Invalid size');
        const blob = await response.blob();
        if (blob.size !== size || !blob.type.startsWith('audio/')) throw Error('Incomplete file');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = q.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0,160) +
          (/mp4|m4a/i.test(blob.type) ? '.m4a' : '.mp3');
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 15000);
      }).catch(() => window.open(url, '_blank', 'noopener'));
      return;
    }
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', '');
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  },
  saveOffline: (track: Track): void => {
    void import('../store/offlineStore').then(({ useOfflineStore }) => useOfflineStore.getState().download([track])).catch(() => {});
  },
  removeTrackFromPlaylist: async (playlistId: string, trackId: string): Promise<void> => {
    await apiClient.delete(`/playlists/${playlistId}/tracks/${trackId}`);
    forgetPlaylist(playlistId);
  },

  // Favorites (Liked Songs)
  getMyFavorites: async (): Promise<Track[]> => {
    const res = await apiClient.get<Track[]>('/me/favorites');
    return res.data;
  },
  getMyFavoriteIds: async (): Promise<string[]> => {
    const res = await apiClient.get<string[]>('/me/favorites/ids');
    return res.data;
  },
  addFavorite: async (track: Track): Promise<void> => {
    await apiClient.post('/me/favorites', {
      track_id: track.id,
      title: track.title,
      artist_name: track.artist_name,
      cover_url: track.cover_url,
      duration: track.duration,
    });
  },
  removeFavorite: async (trackId: string): Promise<void> => {
    await apiClient.delete(`/me/favorites/${trackId}`);
  },

  // History
  getMyDislikes: async (): Promise<Track[]> => (await apiClient.get('/me/dislikes')).data,
  addDislike: async (track: Track): Promise<void> => {
    await apiClient.post('/me/dislikes', { track_id: track.id, title: track.title, artist_name: track.artist_name,
      cover_url: track.cover_url, duration: Math.max(0, Math.round(track.duration || 0)) });
  },
  removeDislike: async (id: string): Promise<void> => { await apiClient.delete(`/me/dislikes/${encodeURIComponent(id)}`); },

  getMyHistory: async (sc = isSoundcloudEnabled()): Promise<Track[]> => {
    const res = await apiClient.get<Track[]>('/me/history', { params: { sc } });
    return res.data;
  },
  recordHistory: async (track: Track): Promise<void> => {
    await apiClient.post('/me/history', {
      track_id: track.id,
      title: track.title,
      artist_name: track.artist_name,
      cover_url: track.cover_url,
      duration: track.duration,
    });
  },
  recordRecentContext: async (context: {
    context_type: string;
    context_id: string;
    title: string;
    subtitle?: string;
    cover_url?: string;
    query?: string;
    banner_color?: string;
    banner_text?: string;
  }): Promise<void> => {
    window.dispatchEvent(new CustomEvent('spoty:recent-context', { detail: context }));
    try {
      await apiClient.post('/me/history/context', context);
    } catch (e) {}
  },
  getRecentContexts: async (): Promise<RecentContextItem[]> => {
    try {
      const res = await apiClient.get<RecentContextItem[]>('/me/history/contexts');
      return res.data;
    } catch (e) {
      return [];
    }
  },
  getMyStats: async (): Promise<UserStats> => {
    const res = await apiClient.get<UserStats>('/me/history/stats');
    return res.data;
  },

  // Admin & Presence
  getAdminStats: async (userId: number): Promise<AdminStats> => {
    const res = await apiClient.get<AdminStats>('/admin/stats', {
      params: { user_id: userId },
    });
    return res.data;
  },
  getAdminUsers: async (userId: number, limit: number = 20): Promise<AdminUserItem[]> => {
    const res = await apiClient.get<AdminUserItem[]>('/admin/users', {
      params: { user_id: userId, limit },
    });
    return res.data;
  },
  pingPresence: async (userId: number): Promise<void> => {
    try {
      await apiClient.post('/admin/ping', { user_id: userId });
    } catch (e) {}
  },

  // Lyrics (Supports Synchronized Karaoke LRC & Plain Lyrics)
  getLyrics: async (trackId: string, artist: string, title: string, duration?: number) => {
    const res = await apiClient.get(`/tracks/${trackId}/lyrics`, {
      params: { artist, title, duration },
    });
    return res.data as {
      lyrics: string | null;
      synced_lyrics: string | null;
      is_synced: boolean;
      has_lyrics: boolean;
      source?: string;
    };
  },

  // Similar tracks (for Radio Mode / Up Next)
  getSimilarTracks: async (trackId: string, artistName: string, title: string, limit = 20, exclude: string[] = []) => {
    const sc = isSoundcloudEnabled();
    const res = await apiClient.get(`/tracks/${trackId}/similar`, {
      params: { artist_name: artistName, title, limit, exclude: exclude.join(','), sc },
    });
    return (res.data as Track[])
      .filter(t => !excludedFromMix(t) && (sc || !t.id.startsWith('sc_')))
      .map(t => ({ ...t, recommended_automatically: true }));
  },

  // PC & Telegram Account Synchronization
  getWebLink: async (): Promise<{ auth_token: string; web_url: string }> => {
    const res = await apiClient.get('/auth/web-link');
    return res.data;
  },
  requestSyncCode: async (): Promise<SyncRequestResponse> => {
    const res = await apiClient.post<SyncRequestResponse>('/auth/sync/request');
    return res.data;
  },
  checkSyncCode: async (code: string, pollToken: string): Promise<SyncCheckResponse> => {
    const res = await apiClient.get<SyncCheckResponse>(`/auth/sync/check/${code}`, { headers: { 'X-Sync-Poll-Token': pollToken } });
    return res.data;
  },
  confirmSyncCode: async (code: string): Promise<{ status: string; message: string }> => {
    const res = await apiClient.post(`/auth/sync/confirm`, null, { params: { code } });
    return res.data;
  },

  // Custom Background Upload & Wallhaven 4K Wallpaper Search
  uploadCustomBackground: async (file: File): Promise<{
    status: string;
    url: string;
    is_video: boolean;
    preview_url?: string;
    title?: string;
    saved_item?: any;
  }> => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiClient.post<{
      status: string;
      url: string;
      is_video: boolean;
      preview_url?: string;
      title?: string;
      saved_item?: any;
    }>(
      '/auth/customization/upload-bg',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      }
    );
    return res.data;
  },

  searchWallpapers: async (
    q: string = 'anime',
    page: number = 1,
    sorting: string = 'toplist',
    apiKey?: string
  ): Promise<{
    wallpapers: Array<{ id: string; url: string; thumb: string; resolution: string; category: string; colors: string[] }>;
    total: number;
  }> => {
    const params = new URLSearchParams({ q, page: String(page), sorting });
    if (apiKey) params.append('api_key', apiKey);
    const res = await apiClient.get(`/auth/wallpapers/search?${params.toString()}`);
    return res.data;
  },

  resolveYouTube: async (url: string): Promise<{
    status: string;
    video_id: string;
    title: string;
    preview_url: string;
    is_cached: boolean;
    url: string | null;
    message: string;
  }> => {
    const res = await apiClient.get('/auth/customization/resolve-yt', { params: { url } });
    return res.data;
  },

  convertYoutubeBackground: async (url: string): Promise<{
    status: string;
    video_id?: string;
    title?: string;
    url: string;
    preview_url?: string;
    is_video: boolean;
    message: string;
  }> => {
    const res = await apiClient.post<{
      status: string;
      video_id?: string;
      title?: string;
      url: string;
      preview_url?: string;
      is_video: boolean;
      message: string;
    }>('/auth/customization/convert-yt', { url });
    return res.data;
  },

  resolveSteamWorkshop: async (url: string): Promise<{
    status: string;
    workshop_id: string;
    title: string;
    url: string;
    preview_url: string;
    content_type: string;
    is_animated: boolean;
    youtube_id?: string | null;
    local_path: string;
    message: string;
  }> => {
    const res = await apiClient.get('/auth/customization/resolve-steam', {
      params: { url },
    });
    return res.data;
  },
};

