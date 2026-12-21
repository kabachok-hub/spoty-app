import type { Track } from '../../api/types';

export const colors = ['#72ebb5', '#86ccff', '#c4a4ff', '#ff9ebc', '#ffc580', '#eeeeee'];
export const badges = ['', '✦', '♫', '☾', '⚡', '♛'];
export const initial = {
  nickname: '', avatar: '', cover: '', color: colors[0], badge: '', status: '',
  bio: '', track: '', playlist: '', shareTaste: false, shareNow: false,
};
export type Profile = typeof initial;
export const profileKey = (id: number) => 'spoty:local-profile:v1:' + id;
export function readProfile(id: number): Profile {
  try {
    const raw = JSON.parse(localStorage.getItem(profileKey(id)) || '{}');
    const data = {...initial};
    for (const key of Object.keys(data) as (keyof Profile)[]) {
      if (typeof raw[key] === typeof data[key]) Object.assign(data, {[key]:raw[key]});
    }
    if (!colors.includes(data.color)) data.color = colors[0];
    if (!badges.includes(data.badge)) data.badge = '';
    if (!data.avatar.startsWith('data:image/jpeg;base64,')) data.avatar = '';
    return Object.assign(data,{dirty:raw.dirty===true});
  } catch { return {...initial}; }
}

export function taste(tracks: Track[]) {
  const count = new Map<string, number>();
  for (const t of tracks) {
    for (const tag of new Set([...(t.genres || []), ...(t.classified_genres || []), ...(t.moods || [])]
      .filter(s => typeof s === 'string').map(s => s.trim().toLowerCase()).filter(Boolean))) {
      count.set(tag, (count.get(tag) || 0) + 1);
    }
  }
  return [...count].sort((a,b) => b[1] - a[1]).slice(0,5);
}

export function makeCard(p: Profile, tags: string[], playing?: Track) {
  return ['♫ Spoty', p.nickname || 'Слушатель', p.status,
    p.shareTaste && tags.length ? tags.join(' · ') : '',
    p.shareNow && playing ? 'Слушаю ' + playing.artist_name + ' — ' + playing.title : '',
  ].filter(Boolean).join('\n');
}

