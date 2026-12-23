import { ExplicitBadge } from '../cards/ExplicitBadge';
import { ArtistNames, useTrackArtistCredits } from './ArtistNames';
import { SidebarResize } from './SidebarResize';
import { createPortal } from 'react-dom';
import { TrackCanvas, useTrackCanvas } from './TrackCanvas';
import { refreshRecording } from '../../hooks/refreshRecording';
import { showArtworkFallback } from '../../hooks/useTrackArtwork';
import React, { useState } from 'react';
import {
  X,
  Heart,
  Share2,
  FileText,
  Info,
  Check,
  Download,
  ListPlus,
  Disc,
  Play,
  Pause,
  SkipForward,
  SkipBack,
  ChevronRight,
  TrendingUp,
  RefreshCw,
  MoreVertical,
} from 'lucide-react';
import { usePlayerStore } from '../../store/playerStore';
import { useUserStore } from '../../store/userStore';
import { DislikeButton } from './DislikeButton';
import { useNavigationStore } from '../../store/navigationStore';
import { useTelegram } from '../../hooks/useTelegram';
import { api } from '../../api/client';
import { LyricsPanel } from './LyricsPanel';
import { BatchAddToPlaylistModal } from '../modals/BatchAddToPlaylistModal';
import { useCustomizationStore } from '../../store/customizationStore';
import { ProgressBar } from './ProgressBar';

export const NowPlayingSidebar: React.FC = () => {
  const playerStyle = useCustomizationStore((state) => state.playerStyle);
  const coverFilter = useCustomizationStore((state) => state.coverFilter);
  const titleAlign = useCustomizationStore((state) => state.titleAlign);
  const showArtistAvatar = useCustomizationStore((state) => state.showArtistAvatar);

  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const togglePlay = usePlayerStore((state) => state.togglePlay);
  const nextTrack = usePlayerStore((state) => state.nextTrack);
  const prevTrack = usePlayerStore((state) => state.prevTrack);
  const currentTime = usePlayerStore((state) => state.currentTime);
  const duration = usePlayerStore((state) => state.duration);
  const seek = usePlayerStore((state) => state.seek);
  const isOpen = usePlayerStore((state) => state.isNowPlayingOpen);
  const setOpen = usePlayerStore((state) => state.setNowPlayingOpen);
  const activeMix = usePlayerStore((state) => state.activeMix);
  const fullscreen = usePlayerStore(state => state.isFullscreen);
  const canvas = useTrackCanvas(currentTrack?.id, isOpen && !fullscreen);
  const openArtist = useNavigationStore((state) => state.openArtist);
  const setActiveTabNav = useNavigationStore((state) => state.setActiveTab);

  const isLiked = useUserStore((state) =>
    currentTrack ? state.isLiked(currentTrack.id) : false
  );
  const toggleLike = useUserStore((state) => state.toggleLike);

  const credits = useTrackArtistCredits(currentTrack);
  const primaryArtist = credits?.find(artist => artist.id && artist.name) ?? (
    currentTrack?.artist_id ? { id: currentTrack.artist_id, name: currentTrack.artist_name } : undefined
  );
  const isFollowing = useUserStore((state) => primaryArtist ? state.isFollowing(primaryArtist.id) : false);
  const toggleFollowArtist = useUserStore((state) => state.toggleFollowArtist);
  const [pendingArtist, setPendingArtist] = useState<string>();
  const [followError, setFollowError] = useState<string>();

  const { haptic } = useTelegram();
  const [activeTab, setActiveTab] = useState<'lyrics' | 'about'>('lyrics');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [isPlaylistModalOpen, setIsPlaylistModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const handleRefreshTrack = async () => {
    if (!currentTrack) return;
    haptic.impact('medium');
    setIsRefreshing(true);
    try {
      await refreshRecording(currentTrack);
      haptic.notification('success');
    } catch (err) {
      console.error('Refresh track failed:', err);
      haptic.notification('error');
    } finally {
      setIsRefreshing(false);
      setShowMoreMenu(false);
    }
  };

  const handleDownload = () => {
    if (!currentTrack) return;
    haptic.impact('medium');
    setDownloading(true);
    api.downloadTrack(currentTrack);
    setTimeout(() => setDownloading(false), 2500);
  };

  const handleClose = () => {
    haptic.impact('light');
    setOpen(false);
  };

  const handleFollowToggle = async () => {
    if (!currentTrack || !primaryArtist || pendingArtist) return;
    haptic.impact('medium');
    setPendingArtist(primaryArtist.id);
    setFollowError(undefined);
    try {
      const following = await toggleFollowArtist({
        ...primaryArtist,
        picture_url: currentTrack.artist_picture || currentTrack.cover_url || '',
      });
      if (following === isFollowing) setFollowError(primaryArtist.id);
    } finally {
      setPendingArtist(undefined);
    }
  };

  const handleShare = () => {
    if (!currentTrack) return;
    haptic.impact('light');
    const trackUrl = `${window.location.origin}/?trackId=${encodeURIComponent(currentTrack.id)}`;
    const shareText = `🎵 ${currentTrack.title} — ${currentTrack.artist_name}`;

    const tg = (window as any).Telegram?.WebApp;
    if (tg?.openTelegramLink) {
      tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(trackUrl)}&text=${encodeURIComponent(shareText)}`);
      return;
    }

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(`${shareText}\n${trackUrl}`).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    }
  };

  const formatSec = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const panel = (
    <aside
      aria-label="Карточка трека"
      data-panel-open={isOpen}
      className={`spoty-now-playing hidden md:flex fixed top-14 right-0 bottom-[84px] z-30 flex-col
        w-80 lg:w-[340px]
        bg-[#141414]/98 backdrop-blur-2xl border-l border-white/10 shadow-[-12px_0_30px_rgba(0,0,0,0.7)]
        select-none overflow-hidden
        transition-transform duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]
        ${isOpen ? 'translate-x-0 pointer-events-auto' : 'translate-x-full pointer-events-none'}`}
    >
      {isOpen && currentTrack?.cover_url && <img key={currentTrack.cover_url} src={currentTrack.cover_url} alt="" className="panel-wash" />}
      {isOpen && <SidebarResize />}
      {/* ── Top Header ── */}
      <div className={`spoty-side-head flex items-center justify-between px-4 py-3 flex-shrink-0 ${canvas ? 'absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/75 via-black/30 to-transparent' : 'border-b border-white/10 bg-black/20'}`}>
        <div className="flex items-center gap-2 min-w-0 flex-1 pr-2">
          {isPlaying ? (
            <div className="flex items-end gap-0.5 h-3.5 w-3 flex-shrink-0">
              <span className="w-0.5 h-full bg-[#1DB954] rounded-full animate-[soundbar_0.8s_ease-in-out_infinite]" />
              <span className="w-0.5 h-full bg-[#1DB954] rounded-full animate-[soundbar_0.6s_ease-in-out_infinite_0.15s]" />
              <span className="w-0.5 h-full bg-[#1DB954] rounded-full animate-[soundbar_1s_ease-in-out_infinite_0.3s]" />
            </div>
          ) : (
            <Disc size={16} className="text-[#1DB954] flex-shrink-0" />
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-bold text-white truncate">
              {currentTrack ? 'Сейчас играет' : 'Карточка трека'}
            </h2>
            {activeMix && <span className="spoty-side-status block truncate mt-1 text-[11px] font-medium text-zinc-400">{activeMix.title}</span>}
          </div>
        </div>

        <button
          onClick={handleClose}
          className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 active:scale-95 transition flex items-center gap-1"
          aria-label="Свернуть карточку"
          title="Свернуть (закрыть)"
        >
          <ChevronRight size={20} className="text-zinc-300" />
        </button>
      </div>

      {/* ── Main Content Area ── */}
      {!currentTrack ? (
        /* Empty State when no track is currently selected */
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
          <div aria-hidden="true" className="spoty-side-empty-visual relative w-28 h-28 rounded-full bg-gradient-to-tr from-[#121212] via-[#242424] to-[#181818] border-2 border-zinc-700/50 flex items-center justify-center shadow-2xl animate-spin-slow">
            <div className="w-10 h-10 rounded-full bg-[#1DB954]/20 border border-[#1DB954]/40 flex items-center justify-center">
              <Disc size={20} className="text-[#1DB954]" />
            </div>
            <div className="absolute inset-0 rounded-full border border-white/5" />
          </div>

          <div className="space-y-1.5 max-w-[240px]">
            <h3 className="text-base font-bold text-white">Трек не выбран</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Включите любую песню, чтобы здесь появились обложка, синхронные слова песни и сведения об авторе.
            </p>
          </div>

          <button
            onClick={() => {
              haptic.impact('light');
              setActiveTabNav('charts');
              setOpen(false);
            }}
            className="spoty-side-empty-action flex items-center gap-2 px-4 py-2 rounded-full bg-[#1DB954] hover:bg-[#1ed760] text-black text-xs font-bold shadow-lg shadow-[#1DB954]/20 active:scale-95 transition"
          >
            <TrendingUp size={14} />
            <span>Открыть Чарты</span>
          </button>
        </div>
      ) : (
        /* Track Loaded Content */
        <div className="spoty-side-scroll flex-1 overflow-y-auto no-scrollbar p-4 space-y-4">
          {/* Album Artwork: Vinyl Record Mode or Square Cover */}
          {canvas ? <div className="-mx-4 -mt-4" data-testid="canvas-hero">
            <TrackCanvas src={canvas} cover={currentTrack.cover_url || ''} title={currentTrack.title} playing={isPlaying}>
              <div className="spoty-sidebar-canvas-title absolute inset-x-0 bottom-0 px-5 pb-4 pt-16">
                <h3 className="text-[23px] leading-tight font-extrabold text-white break-words line-clamp-2 drop-shadow-sm">{currentTrack.title}</h3>
                <span className="mt-2 max-w-full text-left text-sm font-medium text-white/85 line-clamp-2"><ArtistNames track={currentTrack} /></span>
              </div>
            </TrackCanvas>
          </div> : playerStyle === 'vinyl' ? (
            <div className="spoty-vinyl-wrap relative aspect-square w-full max-w-[270px] mx-auto flex items-center justify-center my-1 select-none">
              {/* Spinning Vinyl Disc */}
              <div
                className={`spoty-vinyl-disc w-full h-full rounded-full vinyl-disc relative flex items-center justify-center shadow-2xl animate-spin-slow ${
                  isPlaying ? 'animation-running' : 'animation-paused'
                }`}
              >
                {/* Vinyl specular reflection shine */}
                <div className="absolute inset-0 rounded-full vinyl-shine pointer-events-none" />

                {/* Center Circular Album Art Label */}
                <div className="w-[50%] h-[50%] rounded-full overflow-hidden relative shadow-inner border-2 border-black/40">
                  <img
                    src={currentTrack.cover_url || '/placeholder.png'}
                    onError={showArtworkFallback}
                    alt={currentTrack.title}
                    className={`w-full h-full object-cover ${
                      coverFilter !== 'none' ? `filter-cover-${coverFilter}` : ''
                    }`}
                  />
                  {/* Center Spindle Hole */}
                  <div className="absolute inset-0 m-auto w-4 h-4 rounded-full bg-zinc-950 border-2 border-white/60 shadow-lg" />
                </div>
              </div>
              {/* Animated turntable tonearm */}
              <svg
                className="spoty-tonearm"
                data-playing={isPlaying ? 'true' : 'false'}
                viewBox="0 0 80 120"
                aria-hidden="true"
              >
                <circle cx="58" cy="18" r="10" fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.38)" strokeWidth="1.5" />
                <circle cx="58" cy="18" r="3.5" fill="#f4f5f7" />
                <path d="M58 18 L48 76 L34 98" fill="none" stroke="rgba(244,245,247,0.88)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="27" y="94" width="12" height="16" rx="2.5" transform="rotate(28 33 102)" fill="#f4f5f7" />
              </svg>
            </div>
          ) : (
            <div
              className={`spoty-side-cover relative aspect-square w-full rounded-2xl overflow-hidden shadow-2xl shadow-black/80 bg-[#1e1e1e] flex-shrink-0 group ${
                playerStyle === 'large' ? 'max-w-none' : 'max-w-[280px] mx-auto'
              }`}
            >
              <img
                src={currentTrack.cover_url || '/placeholder.png'}
                onError={showArtworkFallback}
                alt={currentTrack.title}
                className={`w-full h-full object-cover transition-transform duration-700 ${
                  isPlaying ? 'scale-105' : 'scale-100'
                } ${coverFilter !== 'none' ? `filter-cover-${coverFilter}` : ''}`}
              />
            </div>
          )}

          {/* Track Title, Artist, Avatar, & Actions */}
          {!canvas && <div className="space-y-3">
            <div
              className={`flex items-start justify-between gap-3 ${
                titleAlign === 'center'
                  ? 'flex-col items-center text-center'
                  : titleAlign === 'right'
                  ? 'flex-row-reverse text-right'
                  : 'text-left'
              }`}
            >
              {!canvas && <div className="min-w-0 max-w-full flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 key={currentTrack.id} title={currentTrack.title} className="spoty-side-track-title text-lg font-extrabold text-white leading-tight truncate">
                    {currentTrack.title}
                  </h3>
                  <ExplicitBadge track={currentTrack} />
                </div>
                <div
                  className={`flex items-center gap-2 mt-1 ${
                    titleAlign === 'center'
                      ? 'justify-center'
                      : titleAlign === 'right'
                      ? 'justify-end'
                      : 'justify-start'
                  }`}
                >
                  {showArtistAvatar && (
                    <div className="w-5 h-5 rounded-full overflow-hidden bg-zinc-800 flex-shrink-0 border border-white/20">
                      <img
                        src={currentTrack.artist_picture || currentTrack.cover_url || '/placeholder.png'}
                        onError={showArtworkFallback}
                        alt={currentTrack.artist_name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <span className="text-xs text-zinc-400 font-semibold truncate transition block max-w-full">
                    <ArtistNames track={currentTrack} />
                  </span>
                </div>
              </div>}

            </div>
          </div>

          }
        {/* Tab Switcher: Текст / Сведения */}
        <div role="group" aria-label="Карточка трека" className="spoty-side-tabs flex bg-white/5 rounded-xl p-1 gap-1">
          <button
            aria-pressed={activeTab === 'lyrics'}
            onClick={() => {
              haptic.selection();
              setActiveTab('lyrics');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              activeTab === 'lyrics'
                ? 'bg-white text-black shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <FileText size={14} />
            <span>Текст песни</span>
          </button>

          <button
            aria-pressed={activeTab === 'about'}
            onClick={() => {
              haptic.selection();
              setActiveTab('about');
            }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              activeTab === 'about'
                ? 'bg-white text-black shadow-md'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Info size={14} />
            <span>Сведения</span>
          </button>
        </div>

        {/* ── TAB 1: Live Karaoke Synchronized Lyrics ── */}
        {activeTab === 'lyrics' && (
          <div className="px-1">
            <LyricsPanel
              trackId={currentTrack.id}
              artist={currentTrack.artist_name}
              title={currentTrack.title}
              duration={currentTrack.duration}
              maxHeightClass="max-h-[42vh]" minimal
            />
          </div>
        )}

        {/* ── TAB 2: Artist & Track Credits (as in Spotify Desktop) ── */}
        {activeTab === 'about' && (
          <div className="space-y-3">
            {/* About Artist Card */}
            <div className="spoty-side-meta p-4 rounded-2xl bg-[#1e1e1e]/70 border border-white/5 space-y-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Об исполнителе
              </span>

              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {primaryArtist ? <button type="button" onClick={() => openArtist(primaryArtist.id, primaryArtist.name)}
                    className="block max-w-full truncate text-left text-base font-bold text-white hover:underline">
                    {primaryArtist.name}
                  </button> : <div className="truncate text-base font-bold text-white">{currentTrack.artist_name}</div>}
                  <div className="text-xs text-zinc-400">Основной исполнитель</div>
                </div>

                {primaryArtist && <button
                  onClick={handleFollowToggle}
                  disabled={Boolean(pendingArtist)}
                  aria-pressed={isFollowing}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition active:scale-95 border ${
                    isFollowing
                      ? 'bg-transparent border-white/30 text-white hover:border-white'
                      : 'bg-white border-white text-black hover:scale-105'
                  }`}
                >
                  {pendingArtist === primaryArtist.id ? 'Сохраняем…' : isFollowing ? 'Уже подписаны' : 'Подписаться'}
                </button>}
              </div>
              {followError && followError === primaryArtist?.id && <p role="alert" className="text-xs text-rose-300">
                Не удалось изменить подписку. Попробуй ещё раз.
              </p>}
            </div>

            {/* Track Credits Card */}
            <div className="spoty-side-meta p-4 rounded-2xl bg-[#1e1e1e]/70 border border-white/5 space-y-2.5 text-xs text-left">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block mb-1">
                Сведения о треке
              </span>

              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Трек:</span>
                <span className="font-semibold text-white truncate max-w-[200px]">
                  {currentTrack.title}
                </span>
              </div>

              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Исполнитель:</span>
                <span className="font-semibold text-white truncate max-w-[200px]">
                  <ArtistNames track={currentTrack} />
                </span>
              </div>

              {currentTrack.album_title && (
                <div className="flex justify-between py-1 border-b border-white/5">
                  <span className="text-zinc-400">Альбом:</span>
                  <span className="font-semibold text-white truncate max-w-[200px]">
                    {currentTrack.album_title}
                  </span>
                </div>
              )}

              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Длительность:</span>
                <span className="font-semibold text-white">
                  {Math.floor(currentTrack.duration / 60)}:
                  {(currentTrack.duration % 60).toString().padStart(2, '0')}
                </span>
              </div>

            </div>
          </div>
        )}
      </div>
      )}

      {/* Add Track to Playlist Modal */}
      {currentTrack && (
        <BatchAddToPlaylistModal
          isOpen={isPlaylistModalOpen}
          onClose={() => setIsPlaylistModalOpen(false)}
          tracks={[currentTrack]}
          sourceTitle={currentTrack.title}
        />
      )}
    </aside>
  );
  return createPortal(panel, document.getElementById('root') || document.body);
};
