/** Animate only the control that was pressed, never a restored favorite. */
export function heartFeedback(button: EventTarget, liked: boolean) {
  if (!(button instanceof HTMLElement) || document.documentElement.dataset.visualMode === 'economy' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const heart = button.querySelector('svg');
  if (!heart?.animate) return;
  heart.getAnimations().filter(a => a.id === 'spoty-heart').forEach(a => a.cancel());
  const scales = liked ? [1, 0.72, 1] : [1, 0.82, 1.48, 0.94, 1.12, 1];
  heart.animate(scales.map(scale => ({ transform: `scale(${scale})`, transformOrigin: 'center' })),
    { id: 'spoty-heart', duration: liked ? 210 : 460, easing: 'ease-out' });
}
