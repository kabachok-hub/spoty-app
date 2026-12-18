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
  const tile = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!compact || !tile.current || isCurrentMix || !mix.query || !window.IntersectionObserver) return;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry.intersectionRatio >= 0.6) {
        timer = setTimeout(() => {
          void warmMixStart({ id: mix.id, query: mix.query });
          observer.disconnect();
        }, 650 + Math.max(0, tile.current?.offsetLeft || 0));
      }
    }, { threshold: 0.6 });
    observer.observe(tile.current);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [compact, isCurrentMix, mix.id, mix.query]);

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

  if (compact) return <div ref={tile} className="spoty-daily-tile" style={{ "--mix-color": bannerColor } as React.CSSProperties}
    onPointerEnter={e => { if (e.pointerType === 'mouse' && !isCurrentMix && onPlay && mix.query) warmTimer.current = setTimeout(() => void warmMixStart(mix), 350); }}
    onPointerLeave={() => clearTimeout(warmTimer.current)}>
    <button type="button" className="spoty-daily-open" onClick={handleClick}>
      {mix.cover_url
        ? <img className="spoty-daily-cover" src={mix.cover_url} loading="lazy" alt="" />
        : <span className="spoty-daily-cover" aria-hidden="true" />}
      <span className="spoty-daily-copy"><strong className="block truncate">{displayTitle}</strong>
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
      onPointerEnter={event => {
        if (event.pointerType === 'mouse' && onPlay && !isCurrentMix && mix.query && !mix.is_liked_songs) {
          warmTimer.current = setTimeout(() => void warmMixStart(mix), 350);
        }
      }}
      onPointerLeave={() => clearTimeout(warmTimer.current)}
      className="mix-art-card group relative min-w-0"
    >
      <div className="mix-art-media">
        {mix.cover_url ? (
          <img
            src={mix.cover_url}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="mix-art-placeholder" aria-hidden="true">
            <span className="line-clamp-2">{displayTitle}</span>
          </div>
        )}

        <button type="button" className="mix-art-play" onClick={handlePlayClick}
          disabled={isLoading} aria-pressed={isThisPlaying}
          aria-label={`${isThisPlaying ? (language === 'en' ? 'Pause' : 'Пауза') : (language === 'en' ? 'Play' : 'Включить')} · ${displayTitle}`}>
          {isLoading ? <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" /> :
            isThisPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>
      </div>

      <h3 className="mix-art-title truncate">{displayTitle}</h3>
      <p className="mix-art-subtitle line-clamp-2">{displaySubtitle}</p>
      <button type="button" className="mix-art-open" onClick={handleClick}
        aria-label={`${language === 'en' ? 'Open' : 'Открыть'} · ${displayTitle}`} />
    </div>
  );
};
