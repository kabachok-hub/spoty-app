import type { CSSProperties } from 'react';
import '../../platform/spoty-collection-cards.css';

const genres = [
  { id: 'pop', name: 'Pop', ink: '#f48bb6', paper: '#392332' },
  { id: 'hip-hop', name: 'Hip-Hop', ink: '#e9a372', paper: '#392b26' },
  { id: 'rock', name: 'Rock', ink: '#f07978', paper: '#402629' },
  { id: 'dance', name: 'Dance & EDM', ink: '#79d8d1', paper: '#243c3b' },
  { id: 'indie', name: 'Indie', ink: '#bb9ff2', paper: '#322845' },
  { id: 'chill', name: 'Chill', ink: '#8bb6ed', paper: '#25354a' },
  { id: 'workout', name: 'Workout', ink: '#abd17e', paper: '#303b2b' },
  { id: 'rnb', name: 'R&B', ink: '#f1cc82', paper: '#403528' },
] as const;

type Genre = typeof genres[number]['id'];

function GenreArtwork({ genre }: { genre: Genre }) {
  // Album-style silhouettes, drawn locally: no cover requests or image placeholders.
  const shapes = {
    pop: () => <><path d="M56 2c5 24 11 30 35 35-24 5-30 11-35 35-5-24-11-30-35-35C45 32 51 26 56 2Z" fill="currentColor" /><circle cx="92" cy="12" r="7" fill="currentColor" opacity=".58" /><circle cx="22" cy="65" r="10" fill="currentColor" opacity=".35" /></>,
    'hip-hop': () => <><path d="m51 3 35 21-35 21L16 24Z" fill="currentColor" /><path d="m16 31 35 21 35-21v17L51 69 16 48Z" fill="currentColor" opacity=".51" /><circle cx="84" cy="61" r="12" fill="none" stroke="currentColor" strokeWidth="2" opacity=".58" /></>,
    rock: () => <><path d="M63 1 32 41h23l-9 31 40-47H61Z" fill="currentColor" /><path d="M18 61 74 9M65 70 98 37" stroke="currentColor" strokeWidth="2" opacity=".42" /></>,
    dance: () => <><circle cx="59" cy="36" r="22" fill="currentColor" /><ellipse cx="57" cy="37" rx="43" ry="15" transform="rotate(-25 57 37)" stroke="currentColor" strokeWidth="2" fill="none" opacity=".62" /><circle cx="96" cy="19" r="5" fill="currentColor" /><circle cx="22" cy="55" r="4" fill="currentColor" opacity=".55" /></>,
    indie: () => <><path d="M26 70V33a30 30 0 0 1 60 0v37Z" fill="currentColor" opacity=".43" /><path d="M42 70V38a20 20 0 0 1 40 0v32" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="77" cy="18" r="10" fill="currentColor" /></>,
    chill: () => <><path d="M78 4a32 32 0 1 0 15 49A36 36 0 0 1 78 4Z" fill="currentColor" /><circle cx="88" cy="22" r="8" fill="currentColor" opacity=".52" /><circle cx="34" cy="15" r="4" fill="currentColor" opacity=".45" /></>,
    workout: () => <><path d="M36 8h17l19 28-19 28H36l19-28Z" fill="currentColor" /><path d="M63 8h16l19 28-19 28H63l19-28Z" fill="currentColor" opacity=".44" /><path d="M27 21 15 36l12 15" fill="none" stroke="currentColor" strokeWidth="2" opacity=".5" /></>,
    rnb: () => <><ellipse cx="46" cy="37" rx="23" ry="30" transform="rotate(-32 46 37)" fill="currentColor" opacity=".42" /><ellipse cx="70" cy="37" rx="23" ry="30" transform="rotate(32 70 37)" fill="none" stroke="currentColor" strokeWidth="3" /><circle cx="58" cy="37" r="8" fill="currentColor" /></>,
  };
  return <svg className="spoty-genre-art" aria-hidden="true" focusable="false" viewBox="0 0 110 75">
    {shapes[genre]()}
  </svg>;
}

export function GenreCards({ onSelect }: { onSelect: (name: string) => void }) {
  return <div className="spoty-genre-palette">
    <div className="spoty-genre-grid">
      {genres.map(({ id, name, ink, paper }) => (
        <button type="button" className="spoty-genre-tile" key={id} data-genre={id} onClick={() => onSelect(name)}
          style={{ '--genre-ink': ink, '--genre-paper': paper } as CSSProperties}>
          <span>{name}</span>
          <GenreArtwork genre={id} />
        </button>
      ))}
    </div>
  </div>;
}
