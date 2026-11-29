import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';
import { useTelegram } from '../../hooks/useTelegram';
import { useSettingsStore } from '../../store/settingsStore';
import { usePlayerStore } from '../../store/playerStore';
import { warmMixStart } from '../../platform/useBrowseWarmup';

export interface MixItem {
  id: string;
  title: string;
  title_en?: string;
  banner_text?: string;
  banner_color?: string;
  subtitle: string;
  subtitle_en?: string;
  cover_url?: string;
  query?: string;
  type?: string;
  is_liked_songs?: boolean;
}

interface MixCardProps {
  compact?: boolean;
  mix: MixItem;
  onClick: (mix: MixItem) => void;
  onPlay?: (mix: MixItem) => void;
}

export const MixCard: React.FC<MixCardProps> = ({ mix, onClick, onPlay, compact }) => {
  const { haptic } = useTelegram();
  const language = useSettingsStore((state) => state.language);
  const playingContext = usePlayerStore((state) => state.currentTrack?.playback_context);
  const activeContextUri = usePlayerStore((state) => state.activeContextUri);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const togglePlay = usePlayerStore((state) => state.togglePlay);

  const [isLoading, setIsLoading] = useState(false);
  const warmTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(warmTimer.current), [mix.id, mix.query]);

  // Daily slot IDs are reused for different artist clusters. Only the actual
  // playing context (ID AND query) identifies the mix shown on a card.
  const isCurrentMix = playingContext
    ? playingContext.id === mix.id && playingContext.query === (mix.query || mix.title)
    : activeContextUri === mix.id && !mix.query;
  const isThisPlaying = isCurrentMix && isPlaying;

  const displayTitle = language === 'en' && mix.title_en ? mix.title_en : mix.title;
  const displaySubtitle = language === 'en' && mix.subtitle_en ? mix.subtitle_en : mix.subtitle;

  const bannerColor = mix.banner_color || '#1DB954';

  const handleClick = () => {
    haptic.impact('light');
    onClick(mix);
  };

  const handlePlayClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    haptic.impact('medium');

    if (isCurrentMix) {
      togglePlay();
      return;
    }

    if (onPlay) {
      setIsLoading(true);
      try {
        await onPlay(mix);
      } finally {
        setIsLoading(false);
      }
    } else {
      onClick(mix);
    }
  };

  if (compact) return <div className="spoty-daily-tile" style={{ borderInlineStartColor: bannerColor }}
    onPointerEnter={e => { if (e.pointerType === 'mouse' && !isCurrentMix && onPlay && mix.query) warmTimer.current = setTimeout(() => void warmMixStart(mix), 350); }}
    onPointerLeave={() => clearTimeout(warmTimer.current)}>
    <button type="button" className="spoty-daily-open" onClick={handleClick}>
      {mix.cover_url && <img src={mix.cover_url} loading="lazy" alt="" />}
      <span className="min-w-0"><strong className="block truncate">{displayTitle}</strong>
        <span className="block text-xs truncate text-zinc-400 mt-1">{displaySubtitle}</span></span>
    </button>
    <button type="button" className="spoty-daily-play" aria-pressed={isThisPlaying} disabled={isLoading}
      aria-label={`${isThisPlaying ? (language === 'en' ? 'Pause' : 'Пауза') : (language === 'en' ? 'Play' : 'Включить')} · ${displayTitle}`} onClick={handlePlayClick}>
      {isLoading ? <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" /> :
        isThisPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
    </button>
  </div>;

  return (
    <div
      onClick={handleClick}
      onPointerEnter={event => {
        if (event.pointerType === 'mouse' && onPlay && !isCurrentMix && mix.query && !mix.is_liked_songs) {
          warmTimer.current = setTimeout(() => void warmMixStart(mix), 350);
        }
      }}
      onPointerLeave={() => clearTimeout(warmTimer.current)}
      className="group relative flex flex-col p-2.5 rounded-xl bg-white/[0.025] hover:bg-white/[0.08] active:bg-[#303030] transition-all duration-200 cursor-pointer select-none"
    >
      {/* Artwork with Spotify Mix colored badge */}
      <div className="relative aspect-square w-full rounded-lg overflow-hidden mb-2 bg-[#202020] shadow-md">
        {mix.cover_url ? (
          <img
            src={mix.cover_url}
            alt={displayTitle}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-900 flex items-center justify-center p-3 text-center">
            <span className="text-sm font-bold text-zinc-300 line-clamp-2">{displayTitle}</span>
          </div>
        )}

        {/* Top left Spotify badge */}
        <div className="absolute top-2 left-2 w-3.5 h-3.5 rounded-full bg-black/60 backdrop-blur-sm flex items-center justify-center">
          <span className="w-2 h-2 rounded-full bg-[#1DB954]" />
        </div>

        {/* Bottom Banner Badge (Spotify Mix Style) */}
        {mix.banner_text && (
          <div
            className="absolute bottom-2 left-0 right-0 px-2 py-1 text-black font-extrabold text-xs tracking-tight truncate shadow-md"
            style={{ backgroundColor: bannerColor }}
          >
            {mix.banner_text}
          </div>
        )}

        {/* Floating Green Play Button with instant feedback */}
        <button
          onClick={handlePlayClick}
          disabled={isLoading}
          className={`absolute right-2 bottom-2 w-10 h-10 rounded-full bg-[#1DB954] hover:bg-[#1ed760] hover:scale-105 active:scale-95 text-black shadow-xl flex items-center justify-center transition-all duration-200 z-10 ${
            isThisPlaying ? 'opacity-100 sm:opacity-100 scale-100' : 'opacity-90 sm:opacity-0 sm:group-hover:opacity-100'
          }`}
          aria-label={isThisPlaying ? "Pause Mix" : "Play Mix"}
        >
          {isLoading ? (
            <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
          ) : isThisPlaying ? (
            <Pause size={18} className="fill-black" />
          ) : (
            <Play size={20} className="fill-black translate-x-0.5" />
          )}
        </button>
      </div>

      <h3 className="text-sm font-bold text-white truncate mb-1">{displayTitle}</h3>
      {/* Subtitle / Artist list */}
      <p className="text-xs text-zinc-400 line-clamp-2 leading-snug font-normal mt-0.5">
        {displaySubtitle}
      </p>
    </div>
  );
};
