import { useEffect } from 'react';

const TARGET_SELECTOR = '.spoty-daily-tile, .mix-art-card, .spoty-side-cover';

/** Zero-rerender delegated 3D tilt + cursor spotlight for mouse users. */
export function BetaInteractive() {
  useEffect(() => {
    if (!window.matchMedia('(pointer: fine)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let active: HTMLElement | null = null;
    let raf = 0;
    let lastX = 0;
    let lastY = 0;

    const reset = (el: HTMLElement | null) => {
      if (!el) return;
      el.classList.remove('is-tilted');
      el.style.removeProperty('--mx');
      el.style.removeProperty('--my');
      el.style.removeProperty('--rx');
      el.style.removeProperty('--ry');
    };

    const apply = () => {
      raf = 0;
      if (!active || document.documentElement.dataset.visualMode === 'economy') {
        reset(active);
        active = null;
        return;
      }
      const rect = active.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = Math.max(0, Math.min(1, (lastX - rect.left) / rect.width));
      const py = Math.max(0, Math.min(1, (lastY - rect.top) / rect.height));
      const maxDeg = active.classList.contains('spoty-side-cover') ? 4.5 : 3;
      active.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      active.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      active.style.setProperty('--rx', `${((0.5 - py) * 2 * maxDeg).toFixed(2)}deg`);
      active.style.setProperty('--ry', `${((px - 0.5) * 2 * maxDeg).toFixed(2)}deg`);
      active.classList.add('is-tilted');
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (document.documentElement.dataset.visualMode === 'economy') {
        if (active) {
          reset(active);
          active = null;
        }
        return;
      }
      const target = (event.target as Element | null)?.closest?.(TARGET_SELECTOR) as HTMLElement | null;
      if (target !== active) {
        reset(active);
        active = target;
      }
      if (!active) return;
      lastX = event.clientX;
      lastY = event.clientY;
      if (!raf) raf = requestAnimationFrame(apply);
    };

    const onLeave = () => {
      reset(active);
      active = null;
    };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      reset(active);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return null;
}
