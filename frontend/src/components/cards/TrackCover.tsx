import React, { useEffect, useRef, useState } from 'react';

// One observer for all rows, with a small buffer on either side of the viewport.
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;
function release(el: Element) {
  observer?.unobserve(el);
  waiting.delete(el);
  if (!waiting.size) {
    observer?.disconnect();
    observer = undefined;
  }
}
function observe(el: Element, ready: () => void) {
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const done = waiting.get(entry.target);
      release(entry.target);
      done?.();
    }
  }, { rootMargin: '320px 0px' });
  waiting.set(el, ready);
  observer.observe(el);
  return () => release(el);
}

export const TrackCover = React.memo(function TrackCover({src, title, first}: {
  src?: string; title: string; first: boolean;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [near, setNear] = useState(first || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (!near && ref.current) return observe(ref.current, () => setNear(true));
  }, [near]);
  return <img ref={ref} src={near ? src || '/placeholder.png' : undefined}
    alt={near ? title : ''} width={44} height={44} decoding="async" loading="lazy"
    onError={e => {
      if (e.currentTarget.getAttribute('src') !== '/placeholder.png') e.currentTarget.src = '/placeholder.png';
    }}
    className="w-full h-full object-cover" />;
});

