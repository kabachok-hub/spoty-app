import type { Track } from '../../api/types';

export function ExplicitBadge({ track, className = '' }: { track?: Pick<Track, 'explicit' | 'explicit_level'> | null; className?: string }) {
  if (!track?.explicit && track?.explicit_level !== 1 && track?.explicit_level !== 4) return null;
  return (
    <span
      title="Ненормативная лексика (Explicit)"
      aria-label="Explicit"
      className={`inline-flex items-center justify-center shrink-0 w-[15px] h-[15px] rounded-[3px] bg-white/15 border border-white/15 text-[9px] font-extrabold leading-none text-zinc-200 select-none ${className}`}
    >
      E
    </span>
  );
}
