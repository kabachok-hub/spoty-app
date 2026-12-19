import React from 'react';
import { GripVertical, ArrowUpToLine, X, Trash2, Sparkles } from 'lucide-react';
import { usePlayerStore } from '../../store/playerStore';
import { useTelegram } from '../../hooks/useTelegram';

interface QueueDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QueueDrawer: React.FC<QueueDrawerProps> = ({ isOpen, onClose }) => {
  const currentTrack = usePlayerStore((state) => state.currentTrack);
  const queue = usePlayerStore((state) => state.queue);
  const queueIndex = usePlayerStore((state) => state.queueIndex);
  const activeMix = usePlayerStore((state) => state.activeMix);
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue);
  const setQueue = usePlayerStore((state) => state.setQueue);
  const { haptic, setupBackButton } = useTelegram();
  const [target, setTarget] = React.useState<number>();
  const drag = React.useRef<number>();
  const dropIndex = (event: React.PointerEvent) => {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-upcoming]');
    return row && drawerRef.current?.contains(row) ? Number(row.dataset.upcoming) : undefined;
  };
  const cancelDrag = () => { drag.current = undefined; setTarget(undefined); };
  React.useEffect(cancelDrag, [queue, queueIndex, isOpen]);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const drawerRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);
  React.useEffect(() => {
    if (isOpen) return setupBackButton(true, onClose, 'queue');
  }, [isOpen, onClose, setupBackButton]);

  if (!isOpen) return null;

  const upcomingTracks = queue.slice(queueIndex + 1);

  return (
    <div
      onClick={onClose}
      role="dialog" aria-modal="true" aria-label="Очередь воспроизведения"
      className="fixed inset-0 z-[60] flex flex-col justify-end bg-black/70 backdrop-blur-sm animate-fade-in"
    >
      <div
        ref={drawerRef}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
          if (e.key !== 'Tab') return;
          const controls = Array.from(drawerRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
          const first = controls[0], last = controls[controls.length - 1];
          if (e.shiftKey && document.activeElement === first && last) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last && first) { e.preventDefault(); first.focus(); }
        }}
        className="spoty-queue h-[75vh] w-full bg-[#1e1e1e] border-t border-white/10 rounded-t-3xl flex flex-col p-5 animate-slide-up text-white"
      >
        {/* Drawer Header */}
        <div className="spoty-mobile-queue-header flex items-center justify-between pb-4 border-b border-white/10">
          <h2 className="text-lg font-bold">Очередь</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Закрыть очередь"
            className="p-1 rounded-full text-zinc-400 hover:text-white"
          >
            <X size={22} />
          </button>
        </div>

        {/* Queue List Content */}
        <div className="spoty-mobile-queue-list flex-1 min-h-0 overflow-y-auto pt-4 space-y-6">
          {/* Now Playing */}
          {currentTrack && (
            <div>
              <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
                Сейчас играет
              </div>
              <div className="flex items-center gap-3 p-2 bg-white/5 rounded-xl border border-white/5">
                <img
                  src={currentTrack.cover_url || '/placeholder.png'}
                  alt={currentTrack.title}
                  className="w-12 h-12 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-sm text-[#1DB954] truncate">
                    {currentTrack.title}
                  </div>
                  <div className="text-xs text-zinc-400 truncate">
                    {currentTrack.artist_name}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Active Mix Banner */}
          {activeMix && (
            <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-[#1DB954]/10 border border-[#1DB954]/25">
              <Sparkles size={16} className="text-[#1DB954] flex-shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#1DB954]">
                  Активный микс
                </div>
                <div className="text-xs font-semibold text-white truncate">
                  {activeMix.title}
                </div>
              </div>
              {activeMix.nextMix && (
                <div className="text-[11px] text-zinc-400 max-w-[130px] truncate text-right">
                  Далее: <span className="text-zinc-200">{activeMix.nextMix.title}</span>
                </div>
              )}
            </div>
          )}

          {/* Up Next */}
          <div>
            <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
              Далее ({upcomingTracks.length})
            </div>

            {upcomingTracks.length === 0 ? (
              <div className="text-sm text-zinc-500 py-6 text-center">
                Очередь пуста. Добавьте песню через «Играть следующей».
              </div>
            ) : (
              <div className="space-y-1">
                {upcomingTracks.map((track, idx) => {
                  const absoluteIndex = queueIndex + 1 + idx;
                  return (
                    <div
                      data-upcoming={absoluteIndex}
                      data-drop={target === absoluteIndex}
                      key={`${track.id}-${absoluteIndex}`}
                      className="group flex items-center justify-between p-2 rounded-lg hover:bg-white/5 transition"
                    >
                      <button type="button"
                        onClick={() => {
                          haptic.impact('light');
                          setQueue(queue, absoluteIndex, activeMix);
                        }}
                        className="spoty-mobile-queue-track flex items-center gap-3 min-w-0 flex-1 cursor-pointer text-left"
                        aria-label={`Воспроизвести: ${track.title}`}
                      >
                        <img
                          src={track.cover_url || '/placeholder.png'}
                          alt={track.title}
                          className="w-10 h-10 rounded-md object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-sm text-zinc-200 truncate group-hover:text-white">
                            {track.title}
                          </div>
                          <div className="text-xs text-zinc-400 truncate">
                            {track.artist_name}
                          </div>
                        </div>
                      </button>

                      {upcomingTracks.length > 1 && <button type="button" className="queue-control touch-none"
                        aria-label={`Переместить ${track.title}, стрелки вверх и вниз`} title="Перетащите или используйте ↑ ↓"
                        onPointerDown={e => {
                          if (e.button !== 0 || !e.isPrimary) return;
                          e.currentTarget.setPointerCapture(e.pointerId);
                          drag.current = absoluteIndex;
                        }}
                        onPointerMove={e => {
                          if (drag.current !== absoluteIndex) return;
                          const list = e.currentTarget.closest('.spoty-mobile-queue-list');
                          if (list) {
                            const box = list.getBoundingClientRect();
                            if (e.clientY < box.top + 30) list.scrollTop -= 12;
                            if (e.clientY > box.bottom - 30) list.scrollTop += 12;
                          }
                          setTarget(dropIndex(e));
                        }}
                        onLostPointerCapture={cancelDrag} onPointerCancel={cancelDrag}
                        onPointerUp={e => {
                          const to = dropIndex(e);
                          if (drag.current === absoluteIndex && to !== undefined && to !== absoluteIndex) {
                            usePlayerStore.getState().reorderUpcoming(absoluteIndex, to);
                            haptic.selection();
                          }
                          cancelDrag();
                        }}
                        onKeyDown={e => {
                          if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
                          e.preventDefault(); e.stopPropagation();
                          const to = absoluteIndex + (e.key === 'ArrowUp' ? -1 : 1);
                          usePlayerStore.getState().reorderUpcoming(absoluteIndex, to);
                          requestAnimationFrame(() => drawerRef.current?.querySelector<HTMLButtonElement>(`[data-upcoming="${to}"] .touch-none`)?.focus());
                        }}><GripVertical size={17} /></button>}
                      {idx > 0 && <button className="queue-control" aria-label={`Играть следующей: ${track.title}`} title="Играть следующей"
                        onClick={() => { haptic.selection(); usePlayerStore.getState().moveNext(absoluteIndex); }}>
                        <ArrowUpToLine size={17} />
                      </button>}
                      <button
                        onClick={() => {
                          haptic.notification('warning');
                          removeFromQueue(absoluteIndex);
                        }}
                        className="queue-control hover:text-red-400 transition"
                        title="Убрать из очереди"
                        aria-label={`Убрать из очереди: ${track.title}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
