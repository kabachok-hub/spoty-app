import { useArtistVisibility } from '../hooks/useArtistVisibility';
import '../platform/spoty-discovery-design.css';
import { useBrowseWarmup } from '../platform/useBrowseWarmup';
import { useSettingsStore } from '../store/settingsStore';
import React, { useState, useEffect } from 'react';
import { Search as SearchIcon, X } from 'lucide-react';
import { Track, Artist, Playlist, Album } from '../api/types';
import { api } from '../api/client';
import { TrackRow } from '../components/cards/TrackRow';
import { ArtistCard } from '../components/cards/ArtistCard';
import { PlaylistCard } from '../components/cards/PlaylistCard';
import { GenreCards } from '../components/cards/GenreCards';
import { Skeleton } from '../components/ui/Skeleton';
import { useTelegram } from '../hooks/useTelegram';
import { useNavigationStore } from '../store/navigationStore';

interface SearchPageProps {
  onSelectArtist: (artistId: string) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectAlbum?: (albumId: string) => void;
}

type SearchCategory = 'all' | 'track' | 'artist' | 'album' | 'playlist';

export const SearchPage: React.FC<SearchPageProps> = ({
  onSelectArtist,
  onSelectPlaylist,
  onSelectAlbum,
}) => {
  const [query, setQuery] = useState('');
  const [searchError, setSearchError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [activeType, setActiveType] = useState<SearchCategory>('all');
  const [loading, setLoading] = useState(false);
  const visible = useArtistVisibility();
  const [rawTracks, setTracks] = useState<Track[]>([]);
  const tracks = rawTracks.filter(visible.recording);
  const [rawArtists, setArtists] = useState<Artist[]>([]);
  const artists = rawArtists.filter(visible.artist);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [rawAlbums, setAlbums] = useState<Album[]>([]);
  const albums = rawAlbums.filter(visible.recording);
  useBrowseWarmup(tracks, 'search', !loading && !searchError && !!query.trim());
  const { haptic } = useTelegram();
  const t = useSettingsStore(state => state.t);
  const soundcloudSearch = useSettingsStore(state => state.soundcloudSearch);
  const openAlbum = useNavigationStore((state) => state.openAlbum);

  // Debounce search
  useEffect(() => {
    if (!query.trim()) {
      setSearchError(false);
      setTracks([]);
      setArtists([]);
      setPlaylists([]);
      setAlbums([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setSearchError(false);
    setLoading(true);
    const timeout = setTimeout(async () => {
      try {
        const res = await api.search(query.trim(), activeType, 30, soundcloudSearch);
        if (cancelled) return;
        setTracks(res.tracks || []);
        setArtists(res.artists || []);
        setPlaylists(res.playlists || []);
        setAlbums(res.albums || []);
      } catch (err) {
        if (!cancelled) setSearchError(true);
        console.error('Search error:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => { cancelled = true; clearTimeout(timeout); };
  }, [query, activeType, retry, soundcloudSearch]);

  const handleCategoryClick = (genre: string) => {
    haptic.impact('light');
    setQuery(genre);
  };

  const tabs: { id: SearchCategory; label: string }[] = [
    { id: 'all', label: t('all') },
    { id: 'track', label: t('songs') },
    { id: 'artist', label: t('artists') },
    { id: 'album', label: t('albums') },
    { id: 'playlist', label: t('playlists') },
  ];

  return (
    <div className="spoty-discovery discovery-page p-4 md:p-6 lg:p-8 space-y-6 pb-36 md:pb-28 select-none animate-fade-in">
      <header className="discovery-header">
        <h1 className="discovery-title">{t('search')}</h1>
      </header>
      {/* Search Input Bar */}
      <div className="discovery-search relative max-w-2xl">
        <SearchIcon
          size={20}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t('search_placeholder')}
          placeholder={t('search_placeholder')}
          className="w-full bg-transparent text-white pl-11 pr-12 py-3 text-sm font-medium outline-none"
        />
        {query && (
          <button aria-label="Очистить поиск"
            onClick={() => {
              haptic.impact('light');
              setQuery('');
            }}
            type="button"
            className="discovery-clear absolute right-0 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Filter Tabs when query is present */}
      {query.trim() && (
        <div className="discovery-chips">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => {
                haptic.selection();
                setActiveType(tab.id);
              }}
              type="button"
              aria-pressed={activeType === tab.id}
              className="discovery-chip"
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* When no query: Trending + Browse Categories */}
      {!query.trim() && (
        <div className="space-y-6">
          {/* Trending Searches */}
          <div>
            <h2 className="text-base font-bold text-white mb-3">В тренде</h2>
            <div className="flex flex-wrap gap-2">
              {[
                'тёмный принц', 'королевский XVII', '9mice', 'Егор Крид',
                'Моргенштерн', 'Скриптонит', 'Yanix', 'Playboi Carti',
                'The Weeknd', 'Drake', 'Kendrick Lamar', 'Travis Scott',
              ].map((term) => (
                <button
                  key={term}
                  onClick={() => { haptic.impact('light'); setQuery(term); }}
                  type="button" className="discovery-chip"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>

          {/* Browse Genres */}
          <div>
            <h2 className="text-lg font-bold text-white mb-4">{t('browse_all')}</h2>
            <GenreCards onSelect={handleCategoryClick} />
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-lg" />
          ))}
        </div>
      )}

      {searchError && (
        <div role="alert" className="discovery-state discovery-state-error">
          <p className="font-semibold">Не удалось выполнить поиск</p>
          <p className="text-sm text-zinc-400 mt-1">Проверьте подключение и попробуйте ещё раз.</p>
          <button onClick={() => setRetry(value => value + 1)} type="button" className="discovery-action mt-3">Повторить</button>
        </div>
      )}
      {/* Search Results */}
      {!loading && !searchError && query.trim() && (
        <div className="space-y-6">
          {/* Songs Section */}
          {(activeType === 'all' || activeType === 'track') && tracks.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-white mb-3">{t('songs')}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 md:gap-x-6 gap-y-1">
                {tracks.slice(0, activeType === 'all' ? 8 : 30).map((track, i) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    index={i}
                    queueContext={tracks}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Artists Section */}
          {(activeType === 'all' || activeType === 'artist') && artists.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-white mb-3">{t('artists')}</h3>
              <div className="discovery-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4">
                {artists.slice(0, activeType === 'all' ? 6 : 24).map((artist) => (
                  <ArtistCard
                    key={artist.id}
                    artist={artist}
                    onClick={onSelectArtist}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Albums Section */}
          {(activeType === 'all' || activeType === 'album') && albums.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-white mb-3">{t('albums')}</h3>
              <div className="discovery-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4">
                {albums.slice(0, activeType === 'all' ? 6 : 24).map((album) => (
                  <button type="button"
                    key={album.id}
                    onClick={() => {
                      haptic.impact('light');
                      if (onSelectAlbum) {
                        onSelectAlbum(album.id);
                      } else {
                        openAlbum(album.id);
                      }
                    }}
                    className="discovery-tile group relative min-w-0 flex flex-col text-left"
                  >
                    <span className="discovery-art relative aspect-square w-full overflow-hidden mb-2">
                      <img
                        src={album.cover_url || '/placeholder.png'}
                        alt=""
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </span>
                    <span className="discovery-row-title max-w-full truncate">{album.title}</span>
                    <span className="discovery-meta max-w-full truncate">{album.artist_name || t('album')}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Playlists Section */}
          {(activeType === 'all' || activeType === 'playlist') && playlists.length > 0 && (
            <div>
              <h3 className="text-base font-bold text-white mb-3">{t('playlists')}</h3>
              <div className="discovery-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4">
                {playlists.slice(0, activeType === 'all' ? 6 : 24).map((playlist) => (
                  <PlaylistCard
                    key={playlist.id}
                    playlist={playlist}
                    onClick={onSelectPlaylist}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Empty state */}
          {tracks.length === 0 && artists.length === 0 && albums.length === 0 && playlists.length === 0 && (
            <div role="status" className="discovery-state discovery-state-empty">
              <p className="text-base font-semibold">{t('no_results')}: «{query}»</p>
              <p className="text-xs text-zinc-500 mt-1">
                {t('no_results_desc')}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
