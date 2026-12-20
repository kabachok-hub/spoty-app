import { useMemo } from 'react';
import { useUserStore } from '../store/userStore';
import { artistVisibility } from '../store/recommendationPreferences';

export function useArtistVisibility() {
  const rows = useUserStore(state => state.mutedArtists);
  return useMemo(() => artistVisibility(rows), [rows]);
}
