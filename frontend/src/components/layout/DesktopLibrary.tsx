import { useArtistVisibility } from '../../hooks/useArtistVisibility';
import { useState } from 'react';
import { Library, Plus, Music, Search } from 'lucide-react';
import { LikedSongsArt } from '../cards/LikedSongsArt';
import { useUserStore } from '../../store/userStore';
import { useNavigationStore } from '../../store/navigationStore';
import { artistKey } from '../../store/recommendationPreferences';

export function DesktopLibrary() {
  const [query, setQuery] = useState('');
  const playlists = useUserStore(s => s.playlists);
  const visible = useArtistVisibility();
  const rawArtists = useUserStore(s => s.followedArtists);
  const artists = rawArtists.filter(visible.artist);
  const rawFavorites = useUserStore(s => s.favorites);
  const favorites = rawFavorites.filter(visible.recording);
  const navigate = useNavigationStore(s => s.navigateTo);
  const currentView = useNavigationStore(s => s.currentView);
  const openArtist = useNavigationStore(s => s.openArtist);
  const openLibrary = () => useNavigationStore.getState().setActiveTab('library');
  const keyword = artistKey(query);
  const visibleArtists = keyword ? artists.filter(artist => artistKey(artist.name).includes(keyword)) : artists;
  return <aside className="desktop-library glass-surface" aria-label="Быстрая медиатека">
    <div className="desktop-library-heading flex items-center justify-between mb-5">
      <button onClick={openLibrary} aria-current={currentView.type === "tab" && currentView.tab === "library" ? "page" : undefined} className="flex items-center gap-2 font-bold text-sm min-h-11"><Library size={19}/>Медиатека</button>
      <button onClick={openLibrary} className="p-3 rounded-full hover:bg-white/10" aria-label="Создать плейлист в медиатеке"><Plus size={20}/></button>
    </div>
    {artists.length > 0 && <label className="desktop-library-search mb-3 flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 focus-within:bg-white/[0.16]">
      <Search size={15} className="shrink-0 text-zinc-400" aria-hidden="true" />
      <input type="search" aria-label="Поиск по подпискам" placeholder="Поиск по подпискам"
        value={query} onChange={event => setQuery(event.target.value)}
        className="w-full min-w-0 bg-transparent text-sm text-white outline-none focus-visible:outline-none" />
    </label>}
    {!keyword && <button type="button" onClick={() => navigate({type:'liked_songs'})} aria-current={currentView.type === "liked_songs" ? "page" : undefined} className="library-shortcut spoty-liked-shortcut">
      <LikedSongsArt />
      <span className="min-w-0 text-left"><strong className="block truncate text-sm">Любимые треки</strong><span className="text-xs text-zinc-400">Треков: {favorites.length}</span></span>
    </button>}
    {!keyword && playlists.map(p => <button key={p.id} className="library-shortcut" aria-current={currentView.type === "playlist" && currentView.playlistId === p.id ? "page" : undefined} onClick={() => navigate({type:'playlist',playlistId:p.id})}>
      {p.cover_url ? <img src={p.cover_url} alt="" className="w-12 h-12 rounded-lg object-cover"/> : <span className="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center shrink-0"><Music size={23}/></span>}
      <span className="min-w-0 text-left"><strong className="block truncate text-sm">{p.title}</strong><span className="text-xs text-zinc-400">Плейлист · {p.track_count || 0} треков</span></span>
    </button>)}
    {visibleArtists.map(a => <button key={a.id} className="library-shortcut" aria-current={currentView.type === "artist" && currentView.artistId === a.id ? "page" : undefined} onClick={() => openArtist(a.id,a.name)}>
      <img src={a.picture_url || '/icon.svg'} alt="" className="w-12 h-12 rounded-full object-cover"/>
      <span className="min-w-0 text-left"><strong className="block truncate text-sm">{a.name}</strong><span className="text-xs text-zinc-400">Исполнитель</span></span>
    </button>)}
    {keyword && !visibleArtists.length && <p className="mt-3 text-sm text-zinc-400">Исполнители не найдены.</p>}
    {!playlists.length && !artists.length && <p className="text-sm text-zinc-400 leading-relaxed mt-6">Сохранённые плейлисты и исполнители появятся здесь.</p>}
  </aside>;
}
