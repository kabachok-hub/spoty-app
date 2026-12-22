type Deck = Pick<HTMLAudioElement, 'src' | 'error' | 'readyState' | 'networkState'>;
const pending = new WeakMap<Deck, { url: string; at: number; retried: boolean }>();

export function beginPreparation(deck: Deck, url: string, now: number) {
  const prior = pending.get(deck);
  const same = prior?.url === url && deck.src === url;
  // A second signal (resume or last 25 s) may retry one deferred request.
  if (same && (!deck.error || prior.retried || now - prior.at < 8000)) return false;
  pending.set(deck, { url, at: now, retried: same });
  return true;
}

export function canAdoptPreparation(deck: Deck, url: string, now: number) {
  if (deck.src !== url || deck.error) return false;
  if (deck.readyState >= 1) return true;
  const prior = pending.get(deck);
  // Only adopt a live request. A stalled or rejected preload needs normal playback.
  return deck.networkState === 2 && prior?.url === url && now - prior.at < 15000;
}
