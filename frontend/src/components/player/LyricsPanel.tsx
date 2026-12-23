import React, { useEffect, useState, useRef, useMemo } from 'react';
import { Loader2, FileText, Mic2, Compass } from 'lucide-react';
import { api } from '../../api/client';
import { usePlayerStore } from '../../store/playerStore';
import { useLyricsPrefs, lyricsStyle } from './LyricsSettings';
import { parseLrc, activeLyricIndex, lyricSegments, wordFill } from './lyricsTiming';
import { peekActiveAudio } from '../../hooks/useAudioPlayer';
import { isHostHidden } from '../../platform/nativeBridge';
import { useTelegram } from '../../hooks/useTelegram';

// Seed the word positions before the frame clock takes over.
function WordSweep({ words, shift, jump }: {
  words: NonNullable<ReturnType<typeof lyricSegments>>;
  shift: number;
  jump: (seconds:number)=>void;
}) {
  const now=usePlayerStore.getState().currentTime-shift;
  return <>{words.segments.map((w,i)=>
    <span key={i} className="spoty-word" style={{backgroundPosition:(100-wordFill(now,w.time,w.end))+'% 0'}}
      onClick={words.exact ? e=>{e.stopPropagation();jump(w.time+shift);} : undefined}>{w.text}</span>
  )}</>;
}

interface LyricsPanelProps {
  trackId: string;
  artist: string;
  title: string;
  duration?: number;
  className?: string;
  maxHeightClass?: string;
  minimal?: boolean;
}

export const LyricsPanel: React.FC<LyricsPanelProps> = ({
  trackId,
  artist,
  title,
  duration = 0,
  className = '',
  maxHeightClass = 'max-h-[50vh]',
  minimal = false,
}) => {
  const [syncedRaw, setSyncedRaw] = useState<string | null>(null);
  const [plainRaw, setPlainRaw] = useState<string | null>(null);
  const [isSynced, setIsSynced] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const currentTrackId=usePlayerStore(s=>s.currentTrack?.id);
  const prefs=useLyricsPrefs();
  const trackDuration = usePlayerStore((state) => state.duration) || duration;
  const seek = usePlayerStore((state) => state.seek);
  const { haptic } = useTelegram();

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const [manual,setManual]=useState(false);
  const resume=useRef<number>();
  const pauseFollow=()=>{
    setManual(true);
    window.clearTimeout(resume.current);
    resume.current=window.setTimeout(()=>setManual(false),3500);
  };
  useEffect(()=>()=>window.clearTimeout(resume.current),[]);
  const requestDuration=Math.round((currentTrackId===trackId ? trackDuration : duration) || duration) || undefined;

  // Retry after the exact audio has started: a cold download may not exist at first lyric request.
  const recordingReady=usePlayerStore(s=>s.currentTrack?.id===trackId && s.currentTime>0);

  const loadedTrackRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled=false;
    const sameTrack = loadedTrackRef.current === trackId;
    if (!sameTrack) {
      setLoading(true);setSyncedRaw(null);setPlainRaw(null);setIsSynced(false);setError(false);
      setManual(false);
      loadedTrackRef.current = trackId;
    }
    api.getLyrics(trackId,artist,title,requestDuration).then(data=>{
      if(cancelled)return;
      if(data.has_lyrics){setError(false);setSyncedRaw(data.synced_lyrics);setPlainRaw(data.lyrics);setIsSynced(Boolean(data.is_synced && data.synced_lyrics));}
      setLoading(false);
    }).catch(()=>{if(!cancelled){if(!sameTrack)setError(true);setLoading(false);}});
    return()=>{cancelled=true;};
  },[trackId,artist,title,requestDuration,recordingReady]);

  // Parse synchronized lines and LRC offset tag
  const { parsedLines, lrcOffset } = useMemo(() => {
    if (!isSynced || !syncedRaw) return { parsedLines: [], lrcOffset: 0 };
    const { lines, offsetSec } = parseLrc(syncedRaw);
    return { parsedLines: lines, lrcOffset: offsetSec };
  }, [isSynced, syncedRaw]);

  // Split plain text lines for non-synced fallback
  const plainLines = useMemo(() => {
    if (!plainRaw) return [];
    return plainRaw.split('\n');
  }, [plainRaw]);

  const shift = prefs.delay/1000 - lrcOffset;
  const [activeIndex,setActiveIndex]=useState(-1);
  const playing=usePlayerStore(s=>s.isPlaying);
  const position=useRef(0);
  const paint=useRef<null | ((time:number)=>void)>(null);
  React.useLayoutEffect(()=>{
    if(currentTrackId!==trackId || !parsedLines.length){setActiveIndex(-1);return;}
    let frame=0, last=-1, anchor=0, started=false, index=-2;
    const tick=()=>{
      frame=0;
      const s=usePlayerStore.getState();
      if(s.currentTrack?.id!==trackId)return;
      const clock=performance.now();
      const audio=window.SpotyAndroid ? null : peekActiveAudio();
      let t=s.currentTime;
      if(playing && s.isPlaying && s.seekTarget==null){
        if(audio && audio.readyState>=1 && !audio.seeking){
          t=audio.currentTime;
        }else if(!audio){
          if(t!==last){
            started=last>=0 && t>last && t-last<2;
            anchor=clock;
            last=t;
          }
          if(started)t+=Math.min(.65,(clock-anchor)/1000);
        }
      }
      position.current=t-shift;
      const next=activeLyricIndex(parsedLines,position.current);
      if(next!==index){index=next;setActiveIndex(next);}
      else paint.current?.(position.current);
      if(playing && !document.hidden && !isHostHidden())frame=requestAnimationFrame(tick);
    };
    const sync=()=>{if(!frame)tick()};
    tick();
    const off=usePlayerStore.subscribe((s,prev)=>{if(s.currentTime!==prev.currentTime)sync()});
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('focus',sync);
    return ()=>{off();cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',sync);window.removeEventListener('focus',sync)};
  },[parsedLines,trackId,currentTrackId,playing,shift]);
  const words=useMemo(()=>{
    if(!parsedLines[activeIndex] || prefs.mode==='line') return;
    return lyricSegments(parsedLines[activeIndex],parsedLines[activeIndex+1]?.time ?? (trackDuration-shift),true);
  },[activeIndex,parsedLines,prefs.mode,trackDuration,shift]);

  // Paint only the active line. Audio time drives every frame, including after seeks.
  React.useLayoutEffect(()=>{
    if(!words)return;
    const spans=lineRefs.current[activeIndex]?.querySelectorAll<HTMLElement>('.spoty-word');
    if(!spans?.length)return;
    const previous:number[]=[];
    paint.current=t=>{
      words.segments.forEach((word,i)=>{
        const percent=wordFill(t,word.time,word.end);
        if(spans[i] && previous[i]!==percent){
          spans[i].style.backgroundPositionX=(100-percent)+'%';
          previous[i]=percent;
        }
      });
    };
    paint.current(position.current);
    return ()=>{paint.current=null};
  },[words,activeIndex,playing]);

  // Auto-scroll active line into upper third so each new line rises cleanly into view
  useEffect(() => {
    if (manual) return;
    if (activeIndex < 0 || !isSynced) return;
    const lineEl = lineRefs.current[activeIndex];
    const container = containerRef.current;
    if (!lineEl || !container || container.clientHeight <= 0) return;

    const lineRect = lineEl.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const lineRelativeTop = lineRect.top - containerRect.top;
    const targetOffset = container.clientHeight * (minimal ? 0.28 : 0.25);
    const scrollAdjust = lineRelativeTop - targetOffset;
    if (Math.abs(scrollAdjust) < 6) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const nextTop = Math.max(0, Math.min(maxScroll, container.scrollTop + scrollAdjust));
    container.scrollTo({
      top: nextTop,
      behavior: document.documentElement.dataset.visualMode === 'economy' || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [manual, activeIndex, minimal, isSynced, parsedLines.length, prefs.size, prefs.bold]);

  const jump = (seconds:number) => {
    if(currentTrackId!==trackId) return;
    haptic.selection();
    setManual(false);
    seek(Math.max(0,seconds));
  };

  if (loading) {
    return (
      <div className={`flex flex-col items-center justify-center h-48 gap-3 text-zinc-500 ${className}`}>
        <Loader2 size={26} className="animate-spin text-[#1DB954]" />
        <span className="text-xs font-medium text-zinc-400">Загружаем текст песни…</span>
      </div>
    );
  }

  if (error || (!syncedRaw && !plainRaw)) {
    return (
      <div className={`flex flex-col items-center justify-center h-48 gap-2 text-zinc-500 text-center px-4 ${className}`}>
        <FileText size={32} className="text-zinc-600 mb-1" />
        <span className="text-sm font-bold text-zinc-300">Текст песни недоступен</span>
        <span className="text-xs text-zinc-500">
          Для {title} слова пока не добавлены
        </span>
      </div>
    );
  }

  return (
    <div className={`spoty-karaoke flex flex-col h-full w-full select-none ${className}`} style={lyricsStyle(prefs)} data-mode={prefs.mode}>
      {/* ── Lyrics Header ── */}
      {!minimal && <div className="flex flex-wrap items-center justify-between pb-2 mb-1 px-1 border-b border-white/5 flex-shrink-0 gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1DB954]">
          {isSynced ? (
            <>
              <Mic2 size={13} className="flex-shrink-0" />
              <span>ТЕКСТ ПЕСНИ</span>
            </>
          ) : (
            <>
              <Compass size={13} className="text-amber-400 flex-shrink-0" />
              <span className="text-amber-400">ТЕКСТ ПЕСНИ</span>
            </>
          )}
        </div>

      </div>}
      {!isSynced && <span className="spoty-unsynced-badge">Без таймкодов</span>}

      {/* ── Synchronized Karaoke Lyrics List ── */}
      {isSynced && parsedLines.length > 0 ? (
        <div
          ref={containerRef}
          onWheel={pauseFollow}
          onTouchMove={pauseFollow}
          style={minimal ? undefined : {
            maskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, black 10%, black 90%, rgba(0,0,0,0.6) 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, black 10%, black 90%, rgba(0,0,0,0.6) 100%)',
          }}
          className={`flex-1 min-h-0 overflow-y-auto no-scrollbar px-1 ${minimal ? 'py-4' : 'py-8'} ${maxHeightClass}`}
        >
          <div className="flex flex-col gap-4">
            {parsedLines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPast = idx < activeIndex;
              const distance = Math.abs(idx - activeIndex);

              if (!line.text) {
                const nextTime = parsedLines[idx + 1]?.time ?? 0;
                if (nextTime - line.time >= 5) {
                  return (
                    <div key={idx} aria-label="Инструментальная пауза" className={`flex items-center gap-1.5 py-2 pl-2.5 transition-opacity ${isActive ? 'opacity-100 text-[var(--lyric-ink,#1DB954)]' : 'opacity-40 text-zinc-400'}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    </div>
                  );
                }
                return <div key={idx} className="h-2" />;
              }

              // Opacity based on distance from active line
              let opacity = 1;
              if (isPast) {
                opacity = Math.max(0.55, 0.8 - distance * 0.04);
              } else if (!isActive) {
                opacity = Math.max(0.65, 0.9 - distance * 0.04);
              }

              return (
                <p
                  key={idx}
                  ref={(el) => (lineRefs.current[idx] = el)}
                  role="button"
                  tabIndex={isActive || (activeIndex<0 && idx===0) ? 0 : -1}
                  onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();jump(line.time+shift);}}}
                  onClick={() => jump(line.time+shift)}
                  aria-current={isActive ? 'time' : undefined}
                  className={minimal ? 'spoty-fullscreen-lyric-line lyric-line' : 'spoty-panel-line lyric-line'}
                  style={minimal ? undefined : {
                    opacity: isActive ? 1 : prefs.mode==='cinema' ? opacity*.6 : opacity,
                    transform: isActive ? 'translateX(2px)' : 'scale(1) translateX(0px)',
                    transition: 'opacity 220ms ease, transform 220ms ease, color 220ms ease, background 220ms ease',
                    textShadow: isActive ? '0 2px 12px rgba(0,0,0,.32)' : 'none',
                    color: isActive ? 'var(--lyric-ink)' : isPast ? '#d4d4d8' : '#e4e4e7',
                    fontSize: 'calc(1.1rem * var(--lyric-scale))',
                    fontWeight: 'var(--lyric-weight)',
                    lineHeight: '1.5',
                    cursor: 'pointer',
                    textAlign: 'left',
                    borderLeft: isActive ? '2px solid var(--accent-color,#1DB954)' : '2px solid transparent',
                    paddingLeft: '10px',
                    borderRadius: '6px',
                    paddingTop: '2px',
                    paddingBottom: '2px',
                    background: isActive ? 'color-mix(in srgb,var(--accent-color,#1DB954) 10%,transparent)' : 'transparent',
                  }}
                >
                  {isActive && words ? <WordSweep words={words} shift={shift} jump={jump}/> : line.text}
                </p>
              );
            })}
            <div aria-hidden="true" className="shrink-0 h-[55vh] max-h-64" />
          </div>
        </div>
      ) : (
        <div className={`flex-1 min-h-0 overflow-y-auto px-1 py-4 ${maxHeightClass}`}>
          <div className="flex flex-col gap-3">{plainLines.map((line,i)=><p key={i} className="lyric-plain text-zinc-200 leading-relaxed whitespace-pre-wrap" style={{fontSize:"calc(1rem * var(--lyric-scale))",fontWeight:"var(--lyric-weight)"}}>{line || '\u00A0'}</p>)}</div>
        </div>
      )}
    </div>
  );
};
