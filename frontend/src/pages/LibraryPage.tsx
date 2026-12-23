import { useArtistVisibility } from '../hooks/useArtistVisibility';
import { useSettingsStore } from '../store/settingsStore';
import React, { useState } from 'react';
import { Plus, Heart, Music, Search, UsersRound } from 'lucide-react';
import { useUserStore } from '../store/userStore';
import { SyncModal } from '../components/auth/SyncModal';
import { Modal } from '../components/ui/Modal';
import { useTelegram } from '../hooks/useTelegram';
import { ArtistCard } from '../components/cards/ArtistCard';
import { LikedSongsArt } from '../components/cards/LikedSongsArt';
import { useNavigationStore } from '../store/navigationStore';
import { TrackRow } from '../components/cards/TrackRow';
import { DislikeButton } from '../components/player/DislikeButton';
import { OfflinePanel } from '../components/player/OfflinePanel';
import { artistKey } from '../store/recommendationPreferences';
import { cleanArtworkUrl, thumbArtworkUrl } from '../platform/artworkUrl';

interface LibraryPageProps {
  onSelectPlaylist: (playlistId: string) => void;
  onSelectLikedSongs: () => void;
  onSelectArtist: (artistId: string) => void;
}

type LibraryTab = 'playlists' | 'artists' | 'hidden';

export const LibraryPage: React.FC<LibraryPageProps> = ({
  onSelectPlaylist,
  onSelectLikedSongs,
  onSelectArtist,
}) => {
  const [syncOpen, setSyncOpen] = useState(false);
  const user = useUserStore(state => state.user);
  const isSignedIn = !!user && user.telegram_id !== 999999999;
  const playlists = useUserStore((state) => state.playlists);
  const visible = useArtistVisibility();
  const rawFavorites = useUserStore((state) => state.favorites);
  const favorites = rawFavorites.filter(visible.recording);
  const likedOpen = useNavigationStore(state => state.currentView.type === 'liked_songs');
  const dislikes = useUserStore(s => s.dislikes).filter(visible.recording);
  const mutedArtists = useUserStore(s => s.mutedArtists);
  const toggleMixArtist = useUserStore(s => s.toggleMixArtist);
  const rawFollowedArtists = useUserStore((state) => state.followedArtists);
  const followedArtists = rawFollowedArtists.filter(visible.artist);
  const createPlaylist = useUserStore((state) => state.createPlaylist);
  const { haptic } = useTelegram();
  const t = useSettingsStore(state => state.t);

  const [activeTab, setActiveTab] = useState<LibraryTab>('playlists');
  const [query, setQuery] = useState('');
  const keyword = artistKey(query);
  const visibleArtists = followedArtists.filter(artist => artistKey(artist.name).includes(keyword));
  const visiblePlaylists = playlists.filter(pl => artistKey(pl.title).includes(keyword));
  const matchingTracks = keyword ? favorites.filter(track => artistKey(track.title + ' ' + track.artist_name).includes(keyword)) : [];
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreatePlaylist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;

    setSaveError('');
    setIsSubmitting(true);
    try {
      const pl = await createPlaylist(newTitle.trim(), newDescription.trim() || undefined);
      haptic.notification('success');
      setIsModalOpen(false);
      setNewTitle('');
      setNewDescription('');
      onSelectPlaylist(pl.id);
    } catch (err) {
      setSaveError('Не удалось создать плейлист. Проверьте вход в аккаунт и попробуйте ещё раз.');
      console.error('Failed to create playlist:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="spoty-library-page spoty-discovery discovery-page p-4 md:p-6 lg:p-8 space-y-6 pb-36 md:pb-28 select-none animate-fade-in">
      {/* Header with Title and Create Button */}
      <header className="discovery-header discovery-header-split">
        <h1 className="discovery-title">{t('library')}</h1>
        <button
          onClick={() => {
            haptic.impact('light');
            if (isSignedIn) setIsModalOpen(true); else setSyncOpen(true);
          }}
          className="discovery-action inline-flex items-center gap-1"
          aria-label="Создать плейлист"
        >
          <Plus size={20} /><span className="text-sm font-semibold ml-1">Создать плейлист</span>
        </button>
      </header>

      <label className="discovery-search flex items-center gap-3 px-4 py-3">
        <Search size={18} aria-hidden="true" />
        <input type="search" aria-label="Поиск в медиатеке" placeholder="Трек, исполнитель или плейлист"
          value={query} onChange={e => setQuery(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
      </label>
      {keyword ? <div className="space-y-5">
        {!!matchingTracks.length && <section><h2 className="mb-2 font-bold">Любимые треки</h2>{matchingTracks.map(track =>
          <TrackRow key={track.id} track={track} queueContext={matchingTracks} showIndex={false} />)}</section>}
        {!!visibleArtists.length && <section><h2 className="mb-2 font-bold">{t('artists')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{visibleArtists.map(artist =>
            <ArtistCard key={artist.id} artist={artist} onClick={onSelectArtist} />)}</div></section>}
        {!!visiblePlaylists.length && <section><h2 className="mb-2 font-bold">{t('playlists')}</h2>{visiblePlaylists.map(pl =>
          <button key={pl.id} className="block w-full p-3 text-left rounded-lg hover:bg-white/10" onClick={() => onSelectPlaylist(pl.id)}>{pl.title}</button>)}</section>}
        {!matchingTracks.length && !visibleArtists.length && !visiblePlaylists.length && <p role="status" className="discovery-state discovery-state-empty">В медиатеке ничего не найдено.</p>}
      </div> : <>
      <OfflinePanel />
      {/* Mini Stats */}
      <div className="hidden sm:grid grid-cols-3 gap-2">
        {[
          { value: favorites.length, label: 'Лайков', icon: Heart },
          { value: playlists.length, label: 'Плейлистов', icon: Music },
          { value: followedArtists.length, label: 'Артистов', icon: UsersRound },
        ].map((stat) => (
          <div key={stat.label} className="discovery-stat">
            <stat.icon size={16} aria-hidden="true" className="discovery-stat-icon" />
            <div className="discovery-stat-value">{stat.value}</div>
            <div className="discovery-meta">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Filter Chips */}
      <div className="discovery-chips">
        <button
          onClick={() => {
            haptic.selection();
            setActiveTab('playlists');
          }}
          type="button" aria-pressed={activeTab === 'playlists'} className="discovery-chip"
        >{t('playlists')}</button>
        <button
          onClick={() => {
            haptic.selection();
            setActiveTab('artists');
          }}
          type="button" aria-pressed={activeTab === 'artists'} className="discovery-chip"
        >
          {t('artists')} ({followedArtists.length})
        </button>
        <button type="button" onClick={() => setActiveTab(activeTab === 'hidden' ? 'playlists' : 'hidden')}
          aria-pressed={activeTab === 'hidden'} className="discovery-chip">
          Скрытые ({dislikes.length + mutedArtists.length})
        </button>
      </div>

      {activeTab === 'hidden' && <section className="space-y-3">
        <h2 className="text-lg font-bold">Скрытые исполнители и треки</h2>
        {mutedArtists.map(artist => <div key={artist.id || artist.name} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3">
          <span>{artist.name}<small className="block text-zinc-400">{artist.everywhere ? "Скрыт на этом устройстве" : "Только в миксах"}</small></span><button className="min-h-11 text-sm text-emerald-300" onClick={() => toggleMixArtist(artist)}>{artist.everywhere ? 'Вернуть' : 'Вернуть в миксы'}</button>
        </div>)}
        <p className="text-sm text-zinc-400">Скрытие исполнителя сохраняет подписку и любимые треки. Отдельно скрытые песни не попадают в ваши миксы и радио. Их можно слушать вручную или вернуть в рекомендации.</p>
        {dislikes.length === 0 ? <p className="text-zinc-500 py-8 text-center">Скрытых треков пока нет</p> : dislikes.map(track =>
          <div key={track.id} className="rounded-xl bg-white/5 p-2">
            <TrackRow track={track} showIndex={false} />
            <DislikeButton track={track} label />
          </div>)}
      </section>}

      {/* Playlists View */}
      {activeTab === 'playlists' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
          {/* Prominent Liked Songs Tile */}
          <button type="button"
            onClick={() => {
              haptic.impact('light');
              onSelectLikedSongs();
            }}
            aria-current={likedOpen ? 'page' : undefined}
            className="spoty-liked-shortcut discovery-row flex w-full items-center gap-3 text-left"
          >
            <LikedSongsArt />
            <span className="min-w-0 flex flex-col">
              <span className="discovery-row-title truncate">{t('liked_songs')}</span>
              <span className="discovery-meta truncate">Плейлист · Треков: {favorites.length}</span>
            </span>
          </button>

          {/* User Created Playlists */}
          {playlists.map((pl) => (
            <button type="button"
              key={pl.id}
              onClick={() => {
                haptic.impact('light');
                onSelectPlaylist(pl.id);
              }}
              className="discovery-row flex w-full items-center gap-3 text-left"
            >
              <span className="discovery-art flex items-center justify-center overflow-hidden" aria-hidden="true">
                {thumbArtworkUrl(pl.cover_url, 250) ? (
                  <img
                    src={thumbArtworkUrl(pl.cover_url, 250)}
                    alt=""
                    decoding="async"
                    loading="lazy"
                    onError={(e) => {
                      const full = cleanArtworkUrl(pl.cover_url);
                      const cur = e.currentTarget.getAttribute('src') || '';
                      if (full && cur !== full) e.currentTarget.src = full;
                      else e.currentTarget.hidden = true;
                    }}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <Music size={28} className="text-zinc-600" />
                )}
              </span>
              <span className="min-w-0 flex flex-col">
                <span className="discovery-row-title truncate">{pl.title}</span>
                <span className="discovery-meta truncate">Плейлист · Треков: {pl.track_count || 0}</span>
              </span>
            </button>
          ))}

          {playlists.length === 0 && (
            <div className="discovery-state discovery-state-empty">
              <Music size={36} className="mx-auto mb-2 opacity-50" />
              <p className="font-semibold text-sm">Создайте первый плейлист</p>
              <p className="text-xs mt-1">Нажмите «Создать плейлист», чтобы собрать любимую музыку</p>
            </div>
          )}
        </div>
      )}

      {/* Followed Artists View */}
      {activeTab === 'artists' && (
        <div>
          {followedArtists.length === 0 ? (
            <div className="discovery-state discovery-state-empty">
              <p className="font-semibold text-sm">Здесь появятся ваши исполнители</p>
              <p className="text-xs mt-1">Найдите исполнителя в поиске и нажмите «Подписаться»</p>
            </div>
          ) : visibleArtists.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-400">Исполнители не найдены.</p>
          ) : (
            <div className="discovery-grid grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 md:gap-4">
              {visibleArtists.map((artist) => (
                <ArtistCard
                  key={artist.id}
                  artist={artist}
                  onClick={onSelectArtist}
                />
              ))}
            </div>
          )}
        </div>
      )}

      </>}
      <SyncModal isOpen={syncOpen} onClose={() => setSyncOpen(false)} />
      {/* Create Playlist Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Название плейлиста"
      >
        <form onSubmit={handleCreatePlaylist} className="space-y-4">
          {saveError && <p role="alert" className="text-sm text-amber-300">{saveError}</p>}
          <div>
            <input
              type="text"
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('playlist_name_placeholder')}
              className="w-full bg-[#181818] border border-white/10 rounded-xl px-4 py-3 text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#1DB954]"
            />
          </div>
          <div>
            <textarea
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder={t('description_placeholder')}
              rows={2}
              className="w-full bg-[#181818] border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-[#1DB954] resize-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold text-zinc-400 hover:text-white"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={!newTitle.trim() || isSubmitting}
              className="px-6 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] disabled:opacity-50 text-black font-bold text-sm transition"
            >
              {t('create')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
