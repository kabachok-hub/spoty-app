import { Heart } from 'lucide-react';
import '../../platform/spoty-collection-cards.css';

export function LikedSongsArt({ shelf = false }: { shelf?: boolean }) {
  return <span className={shelf ? 'spoty-liked-art spoty-liked-art--shelf spoty-home-artwork grid' : 'spoty-liked-art'} aria-hidden="true">
    <Heart size={shelf ? 40 : 20} fill="currentColor" strokeWidth={2} />
  </span>;
}
