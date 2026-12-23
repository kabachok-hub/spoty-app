import { useArtistVisibility } from '../hooks/useArtistVisibility';
import { MoodRadio } from '../components/layout/MoodRadio';
import '../platform/spoty-home-design.css';
import { useRecentShelf, mixKey } from '../store/recentShelf';
import { useBrowseWarmup, warmMixStart } from '../platform/useBrowseWarmup';
import React, { useEffect, useState, useRef } from 'react';
import { Play, Github, RefreshCw } from 'lucide-react';
import { Track, Artist, Album, Playlist, ChartsData } from '../api/types';
import { api, apiClient } from '../api/client';
import { SyncModal } from '../components/auth/SyncModal';
import { TrackRow } from '../components/cards/TrackRow';
import { ArtistCard } from '../components/cards/ArtistCard';
import { PlaylistCard } from '../components/cards/PlaylistCard';
import { MixCard, MixItem } from '../components/cards/MixCard';
import { LikedSongsArt } from '../components/cards/LikedSongsArt';
import { Skeleton } from '../components/ui/Skeleton';
import { ScrollableRow } from '../components/ui/ScrollableRow';
import { usePlayerStore, ActiveMixContext } from '../store/playerStore';
import { useUserStore } from '../store/userStore';
import { useSettingsStore } from '../store/settingsStore';
import { artistKey } from '../store/recommendationPreferences';
import { readStartupSnapshot, saveStartupSnapshot } from '../store/startupSnapshot';
import { useNavigationStore } from '../store/navigationStore';
import { useTelegram } from '../hooks/useTelegram';

interface HomePageProps {
  onSelectArtist: (artistId: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectLikedSongs: () => void;
  onSelectMix: (mix: MixItem, nextMix?: MixItem) => void;
  onSelectAlbum?: (albumId: string) => void;
}

type FilterChip = 'all' | 'music' | 'mixes';
type StartupMixes = { daily: MixItem[]; artistClusters?: MixItem[]; best: MixItem[]; filtered: boolean; recent: MixItem[]; scEnabled?: boolean };



export const HomePage: React.FC<HomePageProps> = ({
  onSelectArtist,
  onSelectPlaylist,
  onSelectLikedSongs,
  onSelectMix,
  onSelectAlbum,
}) => {
  const shelf = useRecentShelf();
  const accountId = useUserStore(state => state.user?.telegram_id);
  const playRequest = useRef(0);
  useEffect(() => () => { ++playRequest.current; }, [accountId]);
  const owner = accountId && accountId !== 999999999 ? String(accountId) : '';
  const shelfEntries = shelf.owner === owner ? shelf.entries : [];
  const hiddenMixes = shelf.owner === owner ? shelf.hidden.filter(key => key !== shelf.activeMixKey) : [];
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterChip>('all');
  const [allDaily, setAllDaily] = useState(false);

  const [homeMixes, setHomeMixes] = useState<StartupMixes & { owner: string }>({ daily: [], best: [], recent: [], filtered: false, owner: '' });
  const visible = useArtistVisibility();
  const [rawStations, setStations] = useState<MixItem[]>([]);
  const stations = rawStations.filter(visible.mix);
  const [rawDiscoveryArtists, setDiscoveryArtists] = useState<Artist[]>([]);
  const discoveryArtists = rawDiscoveryArtists.filter(visible.artist);
  const [rawNewReleases, setNewReleases] = useState<Album[]>([]);
  const newReleases = rawNewReleases.filter(visible.recording);
  const [rawRecentItems, setRecentItems] = useState<MixItem[]>([]);
  const recentItems = rawRecentItems.filter(visible.mix);
  const [rawChartTracks, setChartTracks] = useState<Track[]>([]);
  const chartTracks = rawChartTracks.filter(visible.recording);
  const [rawChartArtists, setChartArtists] = useState<Artist[]>([]);
  const chartArtists = rawChartArtists.filter(visible.artist);
  const [rawChartAlbums, setChartAlbums] = useState<any[]>([]);
  const chartAlbums = rawChartAlbums.filter(visible.recording);
  const [chartInfo, setChartInfo] = useState<ChartsData | null>(null);
  const [chartsLoading, setChartsLoading] = useState(true);
  const [chartRetrying, setChartRetrying] = useState(false);
  const [rawRecentTracks, setRecentTracks] = useState<Track[]>([]);
  const recentTracks = rawRecentTracks.filter(visible.recording);

  const playTrack = usePlayerStore((state) => state.playTrack);
  const setQueue = usePlayerStore((state) => state.setQueue);
  const user = useUserStore((state) => state.user);
  const authStatus = useUserStore(state => state.authStatus);
  const initUser = useUserStore(state => state.initUser);
  const rawFavorites = useUserStore((state) => state.favorites);
  const favorites = rawFavorites.filter(visible.recording);
  const rawFollowed = useUserStore((state) => state.followedArtists);
  const followed = rawFollowed.filter(visible.artist);
  const soundcloudSearch = useSettingsStore((state) => state.soundcloudSearch);
  const visibleFavoritesForSeeds = soundcloudSearch ? favorites : favorites.filter(track => !track.id.startsWith('sc_'));
  const trustedArtists = new Set([...followed.map(artist => artist.name), ...visibleFavoritesForSeeds.map(track => track.artist_name)].map(artistKey));
  // Older servers can still send artist mixes seeded by a single play. Until they
  // report filtered history, only show cards anchored to explicit library choices.
  const hasTrustedSeed = (mix: MixItem) => {
    if (mix.id === 'release-radar') return followed.length > 0;
    if (!mix.query) return false;
    const seed = mix.query.startsWith('cluster:') ? mix.query.slice(8).split('|', 1)[0] : mix.query;
    return trustedArtists.has(artistKey(seed));
  };
  const dailyMixes = (homeMixes.owner !== owner ? [] : homeMixes.filtered ? homeMixes.daily : homeMixes.daily.filter(hasTrustedSeed))
    .filter(visible.mix).map(mix => {
      const number = /^daily-mix-(\d+)$/.exec(mix.id)?.[1];
      return number ? { ...mix, title: `Микс ${number}`, title_en: `Mix ${number}`, banner_text: `Микс ${number}` } : mix;
    });
  const personalMixes = dailyMixes.filter(mix => mix.type === 'daily_mix');
  const specialMixes = dailyMixes.filter(mix => mix.type !== 'daily_mix');
  const artistClusters = homeMixes.owner === owner ? (homeMixes.artistClusters ?? []) : [];
  const familiarMixes = [...specialMixes.filter(mix => mix.id === 'discover-weekly'),
    ...artistClusters.filter(visible.mix).filter(mix => homeMixes.filtered || hasTrustedSeed(mix)),
    ...specialMixes.filter(mix => mix.id !== 'discover-weekly')];
  const bestMixes = (homeMixes.owner !== owner ? [] : homeMixes.filtered ? homeMixes.best : homeMixes.best.filter(hasTrustedSeed)).filter(visible.mix);
  const t = useSettingsStore((state) => state.t);
  const { haptic } = useTelegram();

  const [syncOpen, setSyncOpen] = useState(false);
  const isSignedIn = !!user && user.telegram_id !== 999999999;
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadVersion = useRef(0);
  const revalidation = useRef<number>();
  const loadAllData = async (force = false) => {
    window.clearTimeout(revalidation.current);
    useRecentShelf.getState().switchOwner(owner);
    if (force) {
      useRecentShelf.getState().showAllMixes();
      api.invalidateMixTracks();
    }
    const version = ++loadVersion.current;
    const userId = user?.telegram_id;
    const valid = () => version === loadVersion.current && userId === useUserStore.getState().user?.telegram_id;
    if (!userId || userId === 999999999) {
      setStations([]); setDiscoveryArtists([]); setNewReleases([]);
      setRecentItems([]); setRecentTracks([]);
      setLoading(false);
      return;
    }
    const applyMixes = (mixes: StartupMixes) => {
      setHomeMixes({ ...mixes, owner });
      setRecentItems(mixes.recent);
    };
    const cached = readStartupSnapshot<StartupMixes>('home', userId);
    const cacheMatchesSc = Boolean(cached && (cached.scEnabled ?? true) === soundcloudSearch);
    if (cacheMatchesSc && cached && !force) applyMixes(cached);
    if (force) {
      setIsRefreshing(true);
      haptic.impact('medium');
    } else {
      setLoading(!cacheMatchesSc);
    }
    void api.getRecentContexts().then(contexts => {
      if (valid()) useRecentShelf.getState().hydrate(owner, contexts);
    }).catch(() => {});
    void api.getMyHistory(soundcloudSearch).then(history => {
      if (!valid()) return;
      setRecentTracks(history);
      if (!useRecentShelf.getState().entries.some(entry => entry.track)) {
        for (const [i, track] of history.slice(0, 6).entries()) useRecentShelf.getState().addTrack(owner, track, 1 - i);
      }
    }).catch(() => {});
    const refreshMixCards = async (attempt = 0) => {
      const { data: recs } = await apiClient.get('/recommendations/home', {
        params: { include_charts: false, force_refresh: force, sc: soundcloudSearch },
      });
      if (!valid()) return;
      const mixes = { daily: recs.daily_mixes || [], artistClusters: recs.artist_cluster_mixes || [], best: recs.best_mixes || [],
        filtered: recs.taste_history_filtered === true, recent: recs.recent_items || [], scEnabled: soundcloudSearch };
      applyMixes(mixes);
      saveStartupSnapshot('home', userId, mixes);
      if (recs.home_refreshing && attempt < 4) {
        revalidation.current = window.setTimeout(() => {
          if (valid()) void refreshMixCards(attempt + 1).catch(() => {});
        }, 12000);
      }
    };
    try {
      await refreshMixCards();
      if (force) haptic.notification('success');
    } catch (err) {
      console.error('Failed to load home data:', err);
      if (force) {
        haptic.notification('error');
      }
    } finally {
      if (valid()) { setLoading(false); setIsRefreshing(false); }
    }
    if (valid()) {
      void apiClient.get('/recommendations/explore').then(({ data }) => {
        if (!valid()) return;
        setStations(data.recommended_stations || []);
        setDiscoveryArtists(data.discovery_artists || []);
        setNewReleases(data.new_releases || []);
      }).catch(() => {});
    }
  };

  const retryCharts = async () => {
    setChartRetrying(true);
    try {
      const data = await api.getCharts();
      setChartInfo(data);
      setChartTracks(data.tracks);
      setChartArtists(data.artists);
      setChartAlbums(data.albums);
    } catch {
      // Keep any already displayed snapshot; retry remains available.
    } finally {
      setChartsLoading(false);
      setChartRetrying(false);
    }
  };

  useEffect(() => { void retryCharts(); }, []);

  useEffect(() => {
    loadAllData(false);
    const tasteChanged = () => { void loadAllData(true); };
    window.addEventListener('spoty:taste-updated', tasteChanged);
    let refreshedAt = Date.now();
    const refreshExpired = () => {
      if (document.visibilityState === 'visible' && Date.now() - refreshedAt >= 10800000) {
        refreshedAt = Date.now();
        void loadAllData(false);
      }
    };
    const timer = window.setInterval(refreshExpired, 60000);
    document.addEventListener('visibilitychange', refreshExpired);
    return () => {
      loadVersion.current++;
      window.clearTimeout(revalidation.current);
      window.removeEventListener('spoty:taste-updated', tasteChanged);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshExpired);
    };
  }, [accountId, soundcloudSearch]);


  const handleMixClick = (mix: MixItem, allMixesList?: MixItem[]) => {
    haptic.impact('light');
    if (mix.is_liked_songs) {
      onSelectLikedSongs();
      return;
    }
    if ((mix.type === 'album' || mix.id.startsWith('album-')) && onSelectAlbum) {
      const albumId = mix.id.replace('album-', '');
      onSelectAlbum(albumId);
      return;
    }
    if ((mix.type === 'playlist' || mix.id.startsWith('playlist-')) && onSelectPlaylist) {
      const playlistId = mix.id.replace('playlist-', '');
      onSelectPlaylist(playlistId);
      return;
    }
    if (mix.type === 'artist' && onSelectArtist) {
      const artistId = mix.id.replace('artist-', '');
      onSelectArtist(artistId);
      return;
    }

    let nextMix: MixItem | undefined = undefined;
    if (allMixesList && allMixesList.length > 1) {
      const idx = allMixesList.findIndex((m) => m.id === mix.id);
      if (idx !== -1 && idx < allMixesList.length - 1) {
        nextMix = allMixesList[idx + 1];
      }
    }

    useRecentShelf.getState().selectMix(owner, mix);
    // Keep the unfiltered feed order even after moving this card to the recent shelf.
    onSelectMix(mix, nextMix);
  };

  const handlePlayMixDirectly = async (mix: MixItem) => {
    const ticket = ++playRequest.current;
    const intent = usePlayerStore.getState().playbackIntent;
    haptic.impact('medium');
    try {
      const q = mix.query || mix.title;
      api.recordRecentContext({
        context_type: mix.type || 'mix',
        context_id: mix.id,
        title: mix.title,
        subtitle: mix.subtitle || 'Микс дня • Spoty',
        cover_url: mix.cover_url || '',
        query: q,
        banner_color: mix.banner_color,
        banner_text: mix.banner_text,
      });

      const tracks: Track[] = await api.getMixTracks(q, 50, false, mix.id);
      if (ticket !== playRequest.current || useUserStore.getState().user?.telegram_id !== accountId
          || usePlayerStore.getState().playbackIntent !== intent) return;
      if (tracks.length > 0) {
        let nextMix: MixItem | undefined = undefined;
        const allList = personalMixes.some((m) => m.id === mix.id)
          ? personalMixes
          : familiarMixes.some((m) => m.id === mix.id)
          ? familiarMixes
          : bestMixes.some((m) => m.id === mix.id)
          ? bestMixes
          : stations.some(m => m.id === mix.id) ? stations : recentItems;
        const idx = allList.findIndex((m) => m.id === mix.id);
        if (idx !== -1 && idx < allList.length - 1) {
          nextMix = allList[idx + 1];
        }

        const mixContext: ActiveMixContext = {
          ownerId: useUserStore.getState().user?.telegram_id,
          id: mix.id,
          title: mix.title,
          title_en: mix.title_en,
          query: q,
          type: mix.type || 'mix',
          nextMix: nextMix
            ? {
                id: nextMix.id,
                title: nextMix.title,
                title_en: nextMix.title_en,
                subtitle: nextMix.subtitle,
                cover_url: nextMix.cover_url,
                query: nextMix.query || nextMix.title,
                banner_color: nextMix.banner_color,
                banner_text: nextMix.banner_text,
              }
            : null,
        };

        usePlayerStore.getState().setActiveContextUri(mix.id);
        usePlayerStore.getState().setActiveMix(mixContext);
        // The ordinary play action starts the visible list in order.
        if (usePlayerStore.getState().isShuffle) usePlayerStore.getState().toggleShuffle();
        usePlayerStore.getState().setQueue(tracks, 0, mixContext);
      }
    } catch (e) {
      console.error('Failed to play mix:', e);
    }
  };

  const visibleRecentTracks = soundcloudSearch ? recentTracks : recentTracks.filter(track => !track.id.startsWith('sc_'));
  const visibleShelfEntries = shelfEntries.filter(entry =>
    (!entry.mix || visible.mix(entry.mix)) && (!entry.track || visible.recording(entry.track)) &&
    (filter !== 'mixes' || entry.mix) && (soundcloudSearch || !entry.track || !entry.track.id.startsWith('sc_'))
  );
  useBrowseWarmup(visibleRecentTracks.length > 0 ? visibleRecentTracks : chartTracks, 'home', filter !== 'mixes');
  const nextMixToWarm = usePlayerStore(state => state.activeMix?.nextMix);
  const playing = usePlayerStore(state => state.isPlaying);
  useEffect(() => {
    if (!playing || !nextMixToWarm) return;
    const timer = setTimeout(() => void warmMixStart(nextMixToWarm), 4500);
    return () => clearTimeout(timer);
  }, [playing, nextMixToWarm, owner]);

  return (
    <div className="spoty-home p-4 md:p-6 lg:p-8 space-y-7 md:space-y-10 pb-36 md:pb-28 select-none animate-fade-in">
      {/* Top Filter Chips (Spotify style: Все / Музыка / Миксы) */}
      <div className="spoty-home-filters pt-1">
        {[
          { id: 'all' as FilterChip, label: t('all') },
          { id: 'music' as FilterChip, label: t('music') },
          { id: 'mixes' as FilterChip, label: t('mixes') },
        ].map((chip) => (
          <button
            key={chip.id}
            aria-pressed={filter === chip.id}
            onClick={() => {
              haptic.selection();
              setFilter(chip.id);
            }}
            className="spoty-home-filter"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {!isSignedIn && authStatus === 'checking' && (
        <section aria-label="Загружаем профиль" aria-busy="true" className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
          <Skeleton className="h-5 w-1/3 rounded" />
          <Skeleton className="h-8 w-2/3 rounded" />
          <Skeleton className="h-5 w-full rounded" />
        </section>
      )}
      {!isSignedIn && authStatus === 'error' && (
        <section role="status" className="rounded-2xl border border-white/10 bg-white/5 p-5 space-y-3">
          <p className="text-sm text-zinc-300">Не удалось проверить вход. Проверьте соединение и повторите попытку.</p>
          <button onClick={() => void initUser()} className="min-h-11 px-5 rounded-full bg-white/10 text-sm font-semibold">Повторить проверку</button>
        </section>
      )}
      {!isSignedIn && authStatus === 'ready' && (
        <section className="rounded-2xl border border-white/10 bg-[#181d1b]/95 p-5 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wider text-[#1DB954]">Музыка под ваш вкус</div>
          <h2 className="text-xl font-bold">Ваши любимые треки — в одном месте</h2>
          <p className="text-sm text-zinc-300">Войдите через Telegram, чтобы сохранять песни, создавать плейлисты и получать персональные миксы.</p>
          <button onClick={() => setSyncOpen(true)} className="min-h-11 px-5 rounded-full bg-[#1DB954] text-black font-bold text-sm">Войти через Telegram</button>
        </section>
      )}
      <SyncModal isOpen={syncOpen} onClose={() => setSyncOpen(false)} />


      {isSignedIn && (loading || personalMixes.length > 0) && (<>
      {/* Personalized mixes */}
      <div data-testid="made-for-you">
        <div className="spoty-home-heading mb-3">
          <h2 className="text-xl">{t('mixes')}</h2>
          <div className="spoty-home-action-group">
            {personalMixes.length > 4 && filter !== 'mixes' && !loading && (
              <button
                type="button"
                className="spoty-home-action text-[11px] font-medium"
                aria-expanded={allDaily}
                onClick={() => setAllDaily(value => !value)}
              >
                {allDaily ? t('show_less') : t('show_all')}
              </button>
            )}
            <button
              onClick={() => loadAllData(true)}
              disabled={isRefreshing || loading}
              className="spoty-home-action flex items-center gap-1.5"
              title="Обновляется каждые 3 часа"
            >
              <RefreshCw size={13} aria-hidden="true" className={isRefreshing ? 'animate-spin' : ''} />
              <span className="text-[11px] font-medium">{isRefreshing ? 'Обновляем...' : 'Обновить миксы'}</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="spoty-daily-grid">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="w-full h-[76px] rounded-2xl" />
            ))}
          </div>
        ) : (
          <div className="spoty-daily-grid">
            {(allDaily || filter === 'mixes' ? personalMixes : personalMixes.slice(0, 4)).map((mix) => (
                <MixCard key={mix.id} compact
                  mix={mix}
                  onClick={(m) => handleMixClick(m, personalMixes)}
                  onPlay={(m) => handlePlayMixDirectly(m)}
                />
            ))}
          </div>
        )}
      </div>

      </>)}
      {isSignedIn && familiarMixes.some(mix => !hiddenMixes.includes(mixKey(mix))) && <section data-testid="familiar-mixes">
        <h2 className="text-lg font-bold text-white mb-3">{t('made_for_you')}</h2>
        <ScrollableRow>{familiarMixes.filter(mix => !hiddenMixes.includes(mixKey(mix))).map(mix => (
          <div key={mix.id} className="spoty-home-shelf-item">
            <MixCard mix={mix} onClick={m => handleMixClick(m, familiarMixes)} onPlay={handlePlayMixDirectly} />
          </div>
        ))}</ScrollableRow>
      </section>}
      {filter !== 'mixes' && <MoodRadio actions={
        <button type="button" onClick={() => useNavigationStore.getState().setActiveTab('charts')}
          className="spoty-home-action shrink-0">
          Чарты
        </button>
      } />}
      {isSignedIn && (visibleShelfEntries.length > 0 || favorites.length > 0) && (
        <section data-testid="recent-shelf" className="spoty-home-recent rounded-2xl border p-4 md:p-5 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div><h2 className="text-lg font-bold text-white">Недавно слушал</h2>
              <p className="text-xs text-zinc-400 mt-1">Быстрый доступ к твоим трекам и открытым миксам</p></div>
            {hiddenMixes.length > 0 && <button onClick={() => shelf.showAllMixes()} className="text-xs font-semibold text-[#1DB954] py-2">Показать все миксы в подборках</button>}
          </div>
          <ScrollableRow>
            {favorites.length > 0 && filter !== 'mixes' && <button type="button" onClick={onSelectLikedSongs}
              className="spoty-liked-shortcut spoty-home-shelf-item spoty-home-art-card">
              <LikedSongsArt shelf />
              <div className="text-sm font-bold">Любимые треки</div><div className="text-xs text-zinc-400 mt-1">{favorites.length} треков</div>
            </button>}
            {visibleShelfEntries.map(entry => <div key={entry.key} className="spoty-home-shelf-item">
              {entry.mix ? <MixCard mix={entry.mix} onClick={m => handleMixClick(m, [...personalMixes,...familiarMixes,...bestMixes,...stations])} onPlay={handlePlayMixDirectly} /> : entry.track && <button onClick={() => playTrack(entry.track!, visibleShelfEntries.flatMap(e => e.track ? [e.track] : []))} className="group w-full spoty-home-art-card">
                <div className="spoty-home-artwork"><img src={entry.track.cover_url || '/placeholder.png'} alt="" className="w-full h-full object-cover rounded-lg" />
                  <span className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-[#1DB954] text-black flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition"><Play size={18} className="fill-black" /></span></div>
                <div className="text-sm font-bold truncate">{entry.track.title}</div><div className="text-xs text-zinc-400 truncate mt-1">{entry.track.artist_name}</div>
              </button>}
            </div>)}
          </ScrollableRow>
        </section>
      )}

      {isSignedIn && (loading || bestMixes.some(m => !hiddenMixes.includes(mixKey(m)))) && (<>
      {/* More mixes */}
      <div data-testid="top-mixes">
        <h2 className="text-lg font-bold text-white mb-3 tracking-tight">
          {t('your_top_mixes')}
        </h2>

        {loading ? (
          <div className="flex gap-3 overflow-hidden">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="w-36 h-48 rounded-xl flex-shrink-0" />
            ))}
          </div>
        ) : (
          <ScrollableRow>
            {bestMixes.filter(m => !hiddenMixes.includes(mixKey(m))).map((mix) => (
              <div key={mix.id} className="spoty-home-shelf-item">
                <MixCard
                  mix={mix}
                  onClick={(m) => handleMixClick(m, bestMixes)}
                  onPlay={(m) => handlePlayMixDirectly(m)}
                />
              </div>
            ))}
          </ScrollableRow>
        )}
      </div>

      </>)}
      {isSignedIn && stations.length > 0 && <section>
        <h2 className="text-lg font-bold text-white mb-1">Рекомендуемые станции</h2>
        <p className="text-xs text-zinc-400 mb-3">Близкое вашему вкусу — с другими исполнителями. Обновляются каждые 3 часа.</p>
        <ScrollableRow>{stations.filter(m => !hiddenMixes.includes(mixKey(m))).map(mix => <div key={mix.id} className="spoty-home-shelf-item">
          <MixCard mix={mix} onClick={m => handleMixClick(m, stations)} onPlay={handlePlayMixDirectly} />
        </div>)}</ScrollableRow>
      </section>}
      {isSignedIn && filter !== 'mixes' && newReleases.length > 0 && onSelectAlbum && <section>
        <h2 className="text-lg font-bold text-white mb-1">Новинки твоих исполнителей</h2>
        <p className="text-xs text-zinc-400 mb-3">Альбомы, мини-альбомы и синглы за 90 дней</p>
        <ScrollableRow>{newReleases.map(album => <button key={album.id} onClick={() => onSelectAlbum(album.id)}
          className="spoty-home-shelf-item spoty-home-art-card">
          <span className="spoty-home-artwork"><img src={album.cover_url || '/placeholder.png'} alt="" loading="lazy" /></span>
          <p className="text-xs font-semibold text-white truncate">{album.title}</p>
          <p className="text-[11px] text-zinc-400 truncate">{album.artist_name}</p>
          <p className="text-[10px] text-zinc-400 mt-1">{album.release_date} · {album.record_type === 'single' ? 'Сингл' : album.record_type === 'ep' ? 'EP' : 'Альбом'}</p>
        </button>)}</ScrollableRow>
      </section>}
      {isSignedIn && filter !== 'mixes' && discoveryArtists.length > 0 && <section>
        <h2 className="text-lg font-bold text-white mb-1">Откройте новых исполнителей</h2>
        <p className="text-xs text-zinc-400 mb-3">Рядом с теми, кого вы уже слушаете.</p>
        <ScrollableRow>{discoveryArtists.map(artist => <div key={artist.id} className="w-32 flex-shrink-0">
          <ArtistCard artist={artist} onClick={onSelectArtist} />
        </div>)}</ScrollableRow>
      </section>}

      {/* SECTION 4: Top Hits Today */}
      {filter !== 'mixes' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-white">{chartInfo?.title || 'Популярное в Deezer'}</h2>
            <button onClick={() => useNavigationStore.getState().setActiveTab('charts')} className="text-xs font-semibold text-[#1DB954]">Все треки</button>
          </div>
          <p className="text-xs text-zinc-400 mb-3">{chartInfo?.description || 'Рейтинг Deezer; состав зависит от региона источника.'}</p>
          {chartsLoading && !chartInfo && <Skeleton className="h-24 rounded-xl mb-3" />}
          {!chartsLoading && (!chartInfo || chartInfo.stale) && <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-white/5 p-3 mb-3 text-sm text-zinc-300">
            <span>{chartTracks.length ? 'Показываем сохранённую подборку.' : 'Не удалось загрузить подборку.'}</span>
            <button disabled={chartRetrying} onClick={() => void retryCharts()} className="flex items-center gap-1.5 text-[#1DB954] shrink-0 disabled:opacity-50">
              <RefreshCw size={14} className={chartRetrying ? 'animate-spin' : ''} /> Повторить
            </button>
          </div>}

          <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6 gap-y-1">
            {chartTracks.slice(0, 10).map((track, index) => (
              <TrackRow
                key={track.id}
                track={track}
                index={index}
                queueContext={chartTracks}
              />
            ))}
          </div>
        </div>
      )}

      {/* SECTION 5: Popular Artists */}
      {chartArtists.length > 0 && <div>
        <h2 className="text-lg font-bold text-white mb-3">Исполнители из подборки</h2>
        <ScrollableRow>
          {chartArtists.slice(0, 12).map((artist) => (
            <div key={artist.id} className="w-32 flex-shrink-0">
              <ArtistCard artist={artist} onClick={onSelectArtist} />
            </div>
          ))}
        </ScrollableRow>
      </div>}

      {/* SECTION 6: New Releases */}
      {chartAlbums.length > 0 && onSelectAlbum && (
        <div>
          <h2 className="text-lg font-bold text-white mb-3">Альбомы из популярных треков</h2>
          <ScrollableRow>
            {chartAlbums.slice(0, 12).map((album: any) => (
              <div
                key={album.id}
                onClick={() => { haptic.impact('light'); onSelectAlbum!(album.id); }}
                className="w-28 flex-shrink-0 cursor-pointer group"
              >
                <div className="relative aspect-square w-full rounded-xl overflow-hidden mb-1.5 shadow">
                  <img
                    src={album.cover_url || album.cover_medium}
                    alt={album.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                </div>
                <p className="text-xs font-semibold text-white truncate">{album.title}</p>
                <p className="text-[10px] text-zinc-400 truncate">{album.artist_name}</p>
              </div>
            ))}
          </ScrollableRow>
        </div>
      )}


      {/* Footer with Creator GitHub */}
      <div className="pt-8 pb-6 flex flex-col items-center justify-center gap-2 border-t border-white/5 mt-4">
        <a
          href="https://github.com/kabachok-hub"
          onClick={(e) => {
            const tg = (window as any).Telegram?.WebApp;
            if (tg?.openLink) {
              e.preventDefault();
              tg.openLink('https://github.com/kabachok-hub');
            }
          }}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 active:scale-95 border border-white/10 text-xs font-semibold text-zinc-300 hover:text-white transition group"
        >
          <Github size={16} className="text-zinc-400 group-hover:text-white transition" />
          <span>GitHub: kabachok-hub</span>
        </a>
        <div className="text-[11px] text-zinc-500">
          Spoty • 2026
        </div>
      </div>
    </div>
  );
};
