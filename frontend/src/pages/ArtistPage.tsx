import { useArtistVisibility } from '../hooks/useArtistVisibility';
import React, { useEffect, useState } from 'react';
import { Play, Pause, Shuffle, Check, Plus, EyeOff, BadgeCheck } from 'lucide-react';
import { Artist, Track, Album } from '../api/types';
import { api, apiClient } from '../api/client';
import { TrackRow } from '../components/cards/TrackRow';
import { Skeleton } from '../components/ui/Skeleton';
import { ScrollableRow } from '../components/ui/ScrollableRow';
import { usePlayerStore } from '../store/playerStore';
import { useUserStore } from '../store/userStore';
import { useSettingsStore } from '../store/settingsStore';
import { useNavigationStore } from '../store/navigationStore';
import { useTelegram } from '../hooks/useTelegram';

type ArtistPlayWindow = {
  source: 'spoty_history';
  metric: 'recorded_playback_events';
  window_days: 30;
  from_utc: string;
  to_utc: string;
  play_count: number;
};

function isArtistPlayWindow(value: ArtistPlayWindow | null | undefined): value is ArtistPlayWindow {
  return !!value && value.source === 'spoty_history' && value.metric === 'recorded_playback_events'
    && value.window_days === 30 && Number.isSafeInteger(value.play_count) && value.play_count >= 0
    && typeof value.to_utc === 'string' && value.to_utc.endsWith('Z')
    && typeof value.from_utc === 'string' && value.from_utc.endsWith('Z')
    && Date.parse(value.to_utc) - Date.parse(value.from_utc) === 30 * 24 * 60 * 60 * 1000;
}

type ArtistResource<T> =
  | { status: 'loading' }
  | { status: 'ready'; value: T }
  | { status: 'failed'; notFound: boolean };

const loadingResource = { status: 'loading' } as const;

function isArtistNotFound(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { detail?: unknown } } } | null)?.response;
  return response?.status === 404 && response.data?.detail === 'Artist not found';
}

function useArtistResource<T>(artistId: string, request: (id: string) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ artistId: string; attempt: number; result: ArtistResource<T> }>();
  useEffect(() => {
    let live = true;
    const publish = (result: ArtistResource<T>) => {
      if (live) setState({ artistId, attempt, result });
    };
    publish(loadingResource);
    void (async () => {
      try {
        publish({ status: 'ready', value: await request(artistId) });
      } catch (error) {
        publish({ status: 'failed', notFound: isArtistNotFound(error) });
      }
    })();
    return () => { live = false; };
  }, [artistId, attempt, request]);

  return {
    result: state?.artistId === artistId && state.attempt === attempt ? state.result : loadingResource,
    retry: () => setAttempt((previous) => previous + 1),
  };
}

function ArtistLoadError({ message, retryLabel, onRetry }: { message: string; retryLabel: string; onRetry: () => void }) {
  return (
    <div className="discovery-state discovery-state-error">
      <p role="status">{message}</p>
      <button type="button" onClick={onRetry} className="discovery-action mt-3">
        {retryLabel}
      </button>
    </div>
  );
}

interface ArtistPageProps {
  artistId: string;
  onBack: () => void;
  onSelectAlbum?: (albumId: string) => void;
}

export const ArtistPage: React.FC<ArtistPageProps> = ({
  artistId,
  onBack,
  onSelectAlbum,
}) => {
  const [category, setCategory] = useState('Все');
  const visible = useArtistVisibility();
  const [rawRelated, setRelated] = useState<Artist[]>([]);
  const related = rawRelated.filter(visible.artist);
  const [playedWindow, setPlayedWindow] = useState<{ owner: number; artist: string; stats: ArtistPlayWindow }>();
  const userId = useUserStore(state => state.user?.telegram_id);
  const profile = useArtistResource(artistId, api.getArtist);
  const popular = useArtistResource(artistId, api.getArtistTopTracks);
  const discography = useArtistResource(artistId, api.getArtistAlbums);
  const artist = profile.result.status === 'ready' ? profile.result.value : null;
  const rawTopTracks = popular.result.status === 'ready' ? popular.result.value ?? [] : [];
  const topTracks = rawTopTracks.filter(visible.recording);
  const rawAlbums = discography.result.status === 'ready' ? discography.result.value ?? [] : [];
  const albums = rawAlbums.filter(visible.recording);
  const [rawScTracks, setScTracks] = useState<Track[]>([]);
  const scTracks = rawScTracks.filter(visible.recording);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [showAllScTracks, setShowAllScTracks] = useState(false);
  const [playingAlbumId, setPlayingAlbumId] = useState<string | null>(null);
  const spotifyId = /^sp_([A-Za-z0-9]{22})$/.exec(artistId)?.[1];
  const soundcloudSearch = useSettingsStore((state) => state.soundcloudSearch);

  const canonicalArtistId = artist?.canonical_id || artistId;
  const isFollowing = useUserStore((state) => state.isFollowing(canonicalArtistId) || state.isFollowing(artistId));
  const toggleHidden = useUserStore(state => state.toggleMixArtist);
  const toggleFollowArtist = useUserStore((state) => state.toggleFollowArtist);
  const setQueue = usePlayerStore((state) => state.setQueue);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const togglePlay = usePlayerStore((state) => state.togglePlay);
  const activeContextUri = usePlayerStore((state) => state.activeContextUri);
  const setActiveContextUri = usePlayerStore((state) => state.setActiveContextUri);
  const t = useSettingsStore((state) => state.t);
  const ru = useSettingsStore((state) => state.language) === 'ru';
  const copy = ru ? {
    notFound: 'Исполнитель не найден.',
    profileError: 'Не удалось загрузить страницу исполнителя.',
    tracksError: 'Не удалось загрузить популярные треки.',
    albumsError: 'Не удалось загрузить релизы.',
    retry: 'Повторить',
    back: 'Назад',
  } : {
    notFound: 'Artist not found.',
    profileError: 'Could not load the artist page.',
    tracksError: 'Could not load popular tracks.',
    albumsError: 'Could not load releases.',
    retry: 'Try again',
    back: 'Back',
  };
  const openAlbum = useNavigationStore((state) => state.openAlbum);

  const { haptic, setupBackButton } = useTelegram();

  useEffect(() => {
    const cleanup = setupBackButton(true, onBack);
    return cleanup;
  }, [setupBackButton, onBack]);

  useEffect(() => {
    setShowAllTracks(false);
    setCategory('Все');
    let live = true;
    setRelated([]);
    void apiClient.get<Artist[]>(`/artists/${encodeURIComponent(artistId)}/related`).then(({data}) => {
      if (live && Array.isArray(data)) setRelated(data.filter(a => a.id && a.id !== artistId).slice(0,10));
    }).catch(() => undefined);
    setShowAllScTracks(false);
    return () => { live = false; };
  }, [artistId]);

  const recentPlays = playedWindow && playedWindow.owner === userId && playedWindow.artist === artist?.name
    ? playedWindow.stats : undefined;
  useEffect(() => {
    let live = true;
    setPlayedWindow(undefined);
    if (userId && userId !== 999999999 && artist) {
      const artistName = artist.name;
      void apiClient.get<ArtistPlayWindow>('/me/history/artist-plays/recent', {
        params: {name: artistName},
      }).then(({data}) => {
        if (live && isArtistPlayWindow(data)) setPlayedWindow({ owner: userId, artist: artistName, stats: data });
      }).catch(() => undefined);
    }
    return () => { live = false; };
  }, [artist, userId]);

  useEffect(() => {
    if (!soundcloudSearch) {
      setScTracks([]);
      return;
    }
    let cancelled = false;
    setScTracks([]);
    void api.getArtistSoundCloudTracks(artistId, true, 30)
      .then((rows) => { if (!cancelled) setScTracks(rows || []); })
      .catch(() => { if (!cancelled) setScTracks([]); });
    return () => { cancelled = true; };
  }, [artistId, soundcloudSearch]);

  const visibleTopTracks = soundcloudSearch ? topTracks : topTracks.filter((tr) => !tr.id.startsWith('sc_'));
  const visibleScTracks = !soundcloudSearch
    ? []
    : (albums.length === 0 && visibleTopTracks.length > 0 && visibleTopTracks.every((tr) => tr.id.startsWith('sc_')))
      ? scTracks.filter((st) => !visibleTopTracks.some((tt) => tt.id === st.id))
      : scTracks;

  const playable = visibleTopTracks.length > 0 ? visibleTopTracks : visibleScTracks;
  const handlePlayAll = () => {
    if (playable.length > 0) {
      haptic.impact('medium');
      setQueue(playable, 0);
    }
  };

  const handleShufflePlay = () => {
    if (playable.length > 0) {
      haptic.impact('medium');
      toggleShuffle();
      const randomIdx = Math.floor(Math.random() * playable.length);
      setQueue(playable, randomIdx);
    }
  };

  const handleFollowToggle = () => {
    if (artist) {
      haptic.notification('success');
      const following = useUserStore.getState().followedArtistIds;
      toggleFollowArtist({ ...artist, id: following.has(artistId) ? artistId : canonicalArtistId });
    }
  };

  const handleAlbumClick = (albumId: string) => {
    haptic.impact('light');
    if (onSelectAlbum) {
      onSelectAlbum(albumId);
    } else {
      openAlbum(albumId);
    }
  };

  const handlePlayAlbumDirectly = async (album: Album, e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.impact('medium');

    if (activeContextUri === album.id) {
      togglePlay();
      return;
    }

    setPlayingAlbumId(album.id);
    try {
      const albumData = await api.getAlbum(album.id);
      const albumTracks = (albumData.tracks || []).map((tr) => ({
        ...tr,
        cover_url: tr.cover_url || album.cover_url,
        album_title: tr.album_title || album.title,
        album_id: tr.album_id || album.id,
        artist_name: tr.artist_name || album.artist_name || artist?.name || 'Artist',
        artist_id: tr.artist_id || album.artist_id || artistId,
      }));
      if (albumTracks.length > 0) {
        setActiveContextUri(album.id);
        setQueue(albumTracks, 0);
      }
    } catch (err) {
      console.error('Failed to play album:', err);
    } finally {
      setPlayingAlbumId(null);
    }
  };

  if (profile.result.status === 'loading') {
    return (
      <div className="spoty-discovery discovery-artist p-4 space-y-6 pb-32">
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-10 w-48 rounded-full" />
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (!artist) {
    return (
      <div className="spoty-discovery discovery-artist p-8 text-center">
        <ArtistLoadError
          message={profile.result.status === 'failed' && profile.result.notFound ? copy.notFound : copy.profileError}
          retryLabel={copy.retry}
          onRetry={profile.retry}
        />
        <button
          type="button"
          onClick={onBack}
          className="discovery-action mt-4"
        >
          {copy.back}
        </button>
      </div>
    );
  }

  const groups = [
    {label:'Все', items:albums},
    {label:'Альбомы', items:albums.filter(a => a.record_type === 'album')},
    {label:'Синглы и EP', items:albums.filter(a => ['single','ep'].includes(a.record_type || ''))},
    {label:'Совместные', items:albums.filter(a => (a.artists?.length || 0) > 1 || (a.artists || []).some(x => x.id === canonicalArtistId) && a.artist_id && a.artist_id !== canonicalArtistId)},
  ].filter(g => g.items.length);
  if (!visible.artist(artist)) return (
    <section className="p-8 flex flex-col items-center gap-4 text-center">
      <EyeOff size={32} className="text-zinc-400"/>
      <h2 className="font-bold">{ru ? 'Исполнитель скрыт' : 'Artist hidden'}</h2>
      <p className="text-sm text-zinc-400">{ru ? 'Вернуть исполнителя можно в разделе «Медиатека → Скрытые» на этом устройстве.' : 'Restore this artist in Library → Hidden on this device.'}</p>
      <button className="discovery-chip" onClick={()=>toggleHidden({id:canonicalArtistId,name:artist.name,everywhere:true})}>{ru ? 'Вернуть' : 'Unhide'}</button>
      <button onClick={onBack}>{ru ? 'Назад' : 'Back'}</button>
    </section>
  );
  const displayedTracks = showAllTracks ? visibleTopTracks : visibleTopTracks.slice(0, 5);
  const displayedScTracks = showAllScTracks ? visibleScTracks : visibleScTracks.slice(0, 5);

  return (
    <div className="spoty-discovery discovery-artist pb-32 select-none animate-fade-in">
      {/* Hero Banner Header */}
      <div className="discovery-artist-hero artist-hero relative w-full overflow-hidden">
        <img
          src={artist.picture_url || '/placeholder.png'}
          alt=""
          className="discovery-artist-photo w-full h-full object-cover"
        />
        <div className="discovery-hero-overlay absolute inset-0 flex flex-col justify-end">
          <div className="discovery-eyebrow flex items-center gap-1.5 mb-1">
            <BadgeCheck size={16} className="discovery-badge" />
            <span className="text-white">{t('verified_artist')}</span>
          </div>

          <h1 className="discovery-title mb-2">
            {artist.name}
          </h1>

          {recentPlays && <p className="artist-plays discovery-meta"
            title={`[${recentPlays.from_utc}, ${recentPlays.to_utc}) UTC`}>
            {ru ? 'Твои воспроизведения в Spoty · за 30 дней' : 'Your plays in Spoty · last 30 days'}: {recentPlays.play_count.toLocaleString(ru ? 'ru' : 'en')}
          </p>}
        </div>
      </div>

      {/* Action Buttons Row */}
      <div className="px-5 py-4 flex items-center justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {spotifyId ? <a className="rounded-full border border-white/20 px-4 py-2 text-sm text-white"
            href={`https://open.spotify.com/artist/${spotifyId}`} target="_blank" rel="noreferrer">Открыть в Spotify</a> : <>
          <button
            onClick={handlePlayAll}
            disabled={playable.length === 0}
            className="discovery-play disabled:opacity-40 w-12 h-12 rounded-full flex items-center justify-center"
            aria-label="Play"
          >
            <Play size={26} className="fill-current translate-x-0.5" />
          </button>

          <button
            onClick={handleShufflePlay}
            disabled={playable.length === 0}
            className="discovery-action disabled:opacity-40"
            aria-label="Shuffle play"
          >
            <Shuffle size={22} />
          </button>
          </>}

          <button
            onClick={handleFollowToggle}
            type="button" aria-pressed={isFollowing}
            title={ru ? 'Подписки в медиатеке — твои любимые исполнители' : 'Followed artists are your favorites'}
            className="discovery-chip inline-flex items-center gap-1.5"
          >
            {isFollowing ? (
              <>
                <Check size={14} className="discovery-badge" /> {t('following')}
              </>
            ) : (
              <>
                <Plus size={14} /> {t('follow')}
              </>
            )}
          </button>
          {!!userId && userId !== 999999999 && <button type="button"
            className="discovery-chip inline-flex items-center gap-1.5 hover:text-rose-300"
            title={ru ? 'Скрыть на этом устройстве. Вернуть можно в медиатеке в разделе «Скрытые».' : 'Hide on this device. Restore in Library → Hidden.'}
            onClick={() => {
              haptic.selection();
              toggleHidden({ id: canonicalArtistId, name: artist.name, everywhere: true });
            }}>
            <EyeOff size={15}/> {ru ? 'Скрыть везде' : 'Hide everywhere'}
          </button>}
        </div>
      </div>

      {/* Popular Tracks Section */}
      {popular.result.status !== 'ready' && (
        <section className="px-5 mt-2">
          <h2 className="text-lg font-bold text-white mb-3">{t('popular')}</h2>
          {popular.result.status === 'loading'
            ? <div aria-busy="true"><Skeleton className="h-12 w-full rounded-lg" /></div>
            : <ArtistLoadError message={copy.tracksError} retryLabel={copy.retry} onRetry={popular.retry} />}
        </section>
      )}
      {visibleTopTracks.length > 0 && <div className="px-5 mt-2">
        <h2 className="text-lg font-bold text-white mb-3">{t('popular')}</h2>
        <div className="space-y-1">
          {displayedTracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              index={idx}
              queueContext={visibleTopTracks}
            />
          ))}
        </div>

        {visibleTopTracks.length > 5 && (
          <button
            onClick={() => {
              haptic.selection();
              setShowAllTracks(!showAllTracks);
            }}
            className="mt-3 text-xs font-bold text-zinc-400 hover:text-white transition py-1 inline-block"
          >
            {showAllTracks ? t('show_less') : t('show_all')}
          </button>
        )}
      </div>}

      {discography.result.status !== 'ready' && (
        <section className="px-5 mt-6">
          <h2 className="text-lg font-bold text-white mb-3">{t('discography')}</h2>
          {discography.result.status === 'loading'
            ? <div aria-busy="true"><Skeleton className="h-20 w-full rounded-lg" /></div>
            : <ArtistLoadError message={copy.albumsError} retryLabel={copy.retry} onRetry={discography.retry} />}
        </section>
      )}

      {/* Latest Release Card (Spotify Style) */}
      {albums.length > 0 && albums[0] && (
        <div className="px-5 mt-6">
          <h2 className="text-lg font-bold text-white mb-2.5">{t('new_release')}</h2>
          <div
            onClick={() => handleAlbumClick(albums[0].id)}
            className="discovery-row flex items-center gap-3 cursor-pointer group"
          >
            <div className="discovery-art relative overflow-hidden">
              <img
                src={albums[0].cover_url || '/placeholder.png'}
                alt={albums[0].title}
                className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
              />
              <button
                onClick={(e) => handlePlayAlbumDirectly(albums[0], e)}
                disabled={playingAlbumId === albums[0].id}
                className="absolute right-1.5 bottom-1.5 w-7 h-7 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black shadow-lg flex items-center justify-center transition"
                aria-label="Play Album"
              >
                {playingAlbumId === albums[0].id ? (
                  <div className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Play size={13} className="fill-black translate-x-0.5" />
                )}
              </button>
            </div>
            <div className="flex-1 min-w-0">
              <div className="discovery-row-title truncate">{albums[0].title}</div>
              <div className="discovery-meta truncate">
                {albums[0].release_date ? albums[0].release_date : t('album')}
                {albums[0].nb_tracks ? ` • ${albums[0].nb_tracks} треков` : ''}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Discography / Albums */}
      {albums.length > 0 && (
        <div className="px-5 mt-8">
          <h2 className="text-lg font-bold text-white mb-3">{t('discography')}</h2>
          {groups.length > 1 && <div className="discovery-chips">{groups.map(g =>
            <button key={g.label} type="button" className="discovery-chip" aria-pressed={category === g.label} onClick={() => setCategory(g.label)}>{g.label}</button>
          )}</div>}
          <ScrollableRow>
            {(groups.find(g => g.label === category)?.items || albums).map((album) => {
              const isThisAlbumActive = activeContextUri === album.id;
              const isThisAlbumPlaying = isThisAlbumActive && isPlaying;

              return (
                <div
                  key={album.id}
                  onClick={() => handleAlbumClick(album.id)}
                  className="discovery-tile group relative w-36 sm:w-44 flex-shrink-0 cursor-pointer flex flex-col"
                >
                  <div className="discovery-art relative w-full aspect-square overflow-hidden mb-2">
                    <img
                      src={album.cover_url || '/placeholder.png'}
                      alt={album.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    {/* Floating Green Play Button */}
                    <button
                      onClick={(e) => handlePlayAlbumDirectly(album, e)}
                      disabled={playingAlbumId === album.id}
                      className={`absolute right-2 bottom-2 w-9 h-9 rounded-full bg-[#1DB954] hover:bg-[#1ed760] active:scale-95 text-black shadow-xl flex items-center justify-center transition-all duration-200 z-10 ${
                        isThisAlbumPlaying
                          ? 'opacity-100 scale-100 shadow-lg shadow-black/60'
                          : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
                      }`}
                      aria-label={isThisAlbumPlaying ? 'Pause Album' : 'Play Album'}
                    >
                      {playingAlbumId === album.id ? (
                        <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                      ) : isThisAlbumPlaying ? (
                        <Pause size={18} className="fill-black text-black" />
                      ) : (
                        <Play size={18} className="fill-black translate-x-0.5" />
                      )}
                    </button>
                  </div>
                  <div className="discovery-row-title truncate">
                    {album.title}
                  </div>
                  <div className="discovery-meta truncate">
                    {album.release_date ? album.release_date.split('-')[0] : t('album')}
                    {album.nb_tracks ? ` • ${album.nb_tracks} треков` : ''}
                  </div>
                </div>
              );
            })}
          </ScrollableRow>
        </div>
      )}

      {/* SoundCloud Releases Section */}
      {visibleScTracks.length > 0 && (
        <div data-testid="artist-soundcloud-section" className="px-5 mt-8">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-lg font-bold text-white">На SoundCloud</h2>
              <p className="text-xs text-zinc-400 mt-0.5">Релизы, эксклюзивы и фиты с SoundCloud</p>
            </div>
            <button
              onClick={() => { haptic.impact('medium'); setQueue(visibleScTracks, 0); }}
              className="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white transition"
            >
              Слушать
            </button>
          </div>
          <div className="space-y-1">
            {displayedScTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                index={idx}
                queueContext={visibleScTracks}
              />
            ))}
          </div>
          {visibleScTracks.length > 5 && (
            <button
              onClick={() => {
                haptic.selection();
                setShowAllScTracks(!showAllScTracks);
              }}
              className="mt-3 text-xs font-bold text-zinc-400 hover:text-white transition py-1 inline-block"
            >
              {showAllScTracks ? t('show_less') : t('show_all')}
            </button>
          )}
        </div>
      )}
      {related.length > 0 && <section className="px-4 mt-7">
        <h2 className="text-lg font-bold mb-3">Похожие исполнители</h2>
        <ScrollableRow>{related.map(a => <button key={a.id} className="related-artist" onClick={() => void useNavigationStore.getState().openArtist(a.id,a.name)}>
          <img src={a.picture_url || '/placeholder.png'} loading="lazy" alt="" />
          <span className="block truncate">{a.name}</span>
        </button>)}</ScrollableRow>
      </section>}
    </div>
  );
};
