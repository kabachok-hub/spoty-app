type SnapshotKey = 'home' | 'playlists' | 'following' | 'favorites';
const maxAge = 24 * 60 * 60 * 1000;

export function readStartupSnapshot<T>(key: SnapshotKey, owner: number): T | undefined {
  if (!owner || owner === 999999999) return undefined;
  try {
    const raw = localStorage.getItem('spoty_startup_v1_' + key);
    const snapshot = raw ? JSON.parse(raw) : null;
    if (snapshot?.owner === owner && Date.now() - snapshot.savedAt < maxAge) return snapshot.data;
  } catch { /* The network is still available if local storage is disabled. */ }
}

export function saveStartupSnapshot<T>(key: SnapshotKey, owner: number, data: T) {
  if (!owner || owner === 999999999) return;
  try {
    const raw = JSON.stringify({ owner, data, savedAt: Date.now() });
    if (raw.length <= 196608) localStorage.setItem('spoty_startup_v1_' + key, raw);
  } catch { /* Storage limits never block startup. */ }
}
