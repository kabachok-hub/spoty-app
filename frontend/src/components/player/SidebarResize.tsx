import { useLayoutEffect, useRef, useState } from 'react';

const key = 'spoty:sidebar-extra';
const limit = (n: number) => Math.min(104, Math.max(0, n));
export function SidebarResize() {
  const [extra, setExtra] = useState(() => {
    try { return limit(Number(localStorage.getItem(key)) || 0); } catch { return 0; }
  });
  const origin = useRef<{ x: number; extra: number }>();
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--spoty-panel-extra', extra + 'px');
  }, [extra]);
  function save(value: number) {
    try { localStorage.setItem(key, String(value)); } catch { /* Width remains usable for this session. */ }
  }
  return <div role="separator" tabIndex={0} aria-label="Ширина панели плеера" aria-orientation="vertical"
    aria-valuemin={0} aria-valuemax={104} aria-valuenow={extra} className="spoty-panel-grip"
    onPointerDown={e => { if (e.button !== 0) return; origin.current = { x: e.clientX, extra }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={e => { if (origin.current) setExtra(limit(origin.current.extra + origin.current.x - e.clientX)); }}
    onPointerUp={e => { if (origin.current) { const n = limit(origin.current.extra + origin.current.x - e.clientX); setExtra(n); save(n); } origin.current = undefined; }}
    onLostPointerCapture={() => { origin.current = undefined; }}
    onKeyDown={e => { if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
      e.preventDefault(); const n = limit(e.key === 'Home' ? 0 : e.key === 'End' ? 104 : extra + (e.key === 'ArrowLeft' ? 8 : -8)); setExtra(n); save(n); }} />;
}
