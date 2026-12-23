const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const JSX = require('react/jsx-runtime');
const icons = require('lucide-react');
const labels = {
  search:'Поиск', search_placeholder:'Название или исполнитель', browse_all:'Найти по жанру',
  all:'Все', songs:'Треки', artists:'Артисты', albums:'Альбомы', playlists:'Плейлисты',
  library:'Медиатека', liked_songs:'Любимые треки',
};
const Stub = () => null;
const area = path.join(__dirname, '../src');
function load(file, deps) {
  const code = ts.transpileModule(fs.readFileSync(path.join(area, file), 'utf8'), { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } }).outputText;
  const exp = {};
  vm.runInNewContext(code, { exports: exp, require(id) {
    if (id.endsWith('/useArtistVisibility')) return {useArtistVisibility:()=>({artist:()=>true,recording:()=>true,mix:()=>true})};
    if (id.endsWith('.css')) return {};
    if (id === 'react/jsx-runtime') return JSX;
    if (id === 'lucide-react') return icons;
    if (id === 'react') return deps.react || React;
    assert.ok(id in deps, id);
    return deps[id];
  } });
  return exp;
}
const { GenreCards } = load('components/cards/GenreCards.tsx', {});
const { LikedSongsArt } = load('components/cards/LikedSongsArt.tsx', {});
const genres = ['Pop', 'Hip-Hop', 'Rock', 'Dance &amp; EDM', 'Indie', 'Chill', 'Workout', 'R&amp;B'];
function fixture(currentView = {type:'tab',tab:'library'}, react = React, navigation = []) {
  const common = {
    react, './hooks/useTelegram': {}, '../hooks/useTelegram': { useTelegram: () => ({haptic:{impact(){},selection(){}}}) },
    '../store/settingsStore': {useSettingsStore: selector => selector({t:k=>labels[k]||k,soundcloudSearch:true})},
    '../store/userStore': {useUserStore: selector => selector({user:{telegram_id:1}, favorites:[{id:'one',title:'Fixture track',artist_name:'Fixture artist'}], playlists:[],dislikes:[],mutedArtists:[],followedArtists:[]})},
    '../store/navigationStore': {useNavigationStore: selector => selector({currentView,navigateTo:target=>navigation.push(target)})},
    '../store/recommendationPreferences': {artistKey: value=>value.toLowerCase().trim()},
    '../platform/artworkUrl': load('platform/artworkUrl.ts', {}),
    '../../platform/artworkUrl': load('platform/artworkUrl.ts', {}),
    '../components/cards/LikedSongsArt': {LikedSongsArt},
    '../components/cards/GenreCards': {GenreCards},
    '../components/cards/TrackRow': {TrackRow:Stub}, '../components/cards/ArtistCard': {ArtistCard:Stub},
    '../components/cards/PlaylistCard': {PlaylistCard:Stub}, '../components/ui/Skeleton': {Skeleton:Stub},
    '../components/auth/SyncModal': {SyncModal:Stub}, '../components/ui/Modal': {Modal:Stub},
    '../components/player/DislikeButton': {DislikeButton:Stub}, '../components/player/OfflinePanel': {OfflinePanel:Stub},
    '../platform/useBrowseWarmup': {useBrowseWarmup(){}}, '../api/client': {api:{}},
  };
  return {
    ...load('pages/SearchPage.tsx', common),
    ...load('pages/LibraryPage.tsx', common),
    ...load('components/layout/DesktopLibrary.tsx', {
      react, '../cards/LikedSongsArt': {LikedSongsArt},
      '../../store/userStore': common['../store/userStore'],
      '../../store/navigationStore': common['../store/navigationStore'],
      '../../store/recommendationPreferences': common['../store/recommendationPreferences'],
      '../../platform/artworkUrl': common['../platform/artworkUrl'],
    }),
  };
}
const homeDeps = {
  '../components/layout/MoodRadio': {MoodRadio:Stub},
  '../store/recentShelf': {useRecentShelf:()=>({owner:'1',entries:[],hidden:[]})},
  '../platform/useBrowseWarmup': {useBrowseWarmup(){}},
  '../store/settingsStore': {useSettingsStore: selector => selector({t:k=>labels[k]||k,soundcloudSearch:true})},
  '../store/userStore': {useUserStore: selector => selector({user:{telegram_id:1}, favorites:[{id:'one',title:'Fixture track',artist_name:'Fixture artist'}], followedArtists:[]})},
  '../store/navigationStore': {}, '../store/recommendationPreferences': {artistKey: value=>value.toLowerCase().trim()},
  '../components/cards/LikedSongsArt': {LikedSongsArt},
  '../components/cards/TrackRow': {TrackRow:Stub}, '../components/cards/ArtistCard': {ArtistCard:Stub},
  '../components/cards/PlaylistCard': {PlaylistCard:Stub}, '../components/cards/MixCard': {MixCard:Stub},
  '../components/ui/Skeleton': {Skeleton:Stub},
  '../components/auth/SyncModal': {SyncModal:Stub},
  '../components/ui/ScrollableRow': {ScrollableRow: ({children})=>React.createElement(React.Fragment,null,children)},
  '../store/playerStore': {usePlayerStore: selector => selector({})},
  '../store/startupSnapshot': {}, '../api/client': {},
  '../hooks/useTelegram': {useTelegram:()=>({haptic:{impact(){}}})}
};
const { HomePage } = load('pages/HomePage.tsx', homeDeps);
const walk = el => !React.isValidElement(el) ? [] : [el, ...React.Children.toArray(el.props.children).flatMap(walk)];
const html = component => renderToStaticMarkup(React.createElement(component, {
  onSelectArtist() {}, onSelectPlaylist() {}, onSelectLikedSongs() {},
}));
function hooks({query} = {}) {
  const writes = [];
  let n = 0;
  return { writes, react: { ...React, useEffect(){}, useState: initial => {
    const index = n++;
    return [index === 0 && query !== undefined ? query : initial, value => writes.push([index,value])];
  } } };
}

test('search offers eight distinct local genre illustrations with accessible text and no image requests', () => {
  const { SearchPage } = fixture();
  const markup = html(SearchPage);
  const tiles = [...markup.matchAll(/<button[^>]*data-genre="[^"]+"[^>]*>(.*?)<\/button>/g)].map(match=>match[1]);
  assert.equal(tiles.length, genres.length);
  tiles.forEach((tile, index) => {
    assert.ok(tile.includes('<span>'+genres[index]+'</span>'));
    assert.match(tile, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);
    assert.doesNotMatch(tile, /<img|https?:|mix-mark/);
  });
  assert.equal(new Set(tiles.map(tile => tile.slice(tile.indexOf('<svg')))).size, 8);
});

test('genre uses the unchanged query string and filter controls remain available', () => {
  const a = hooks();
  const search = fixture(undefined, a.react).SearchPage({});
  const genreBlock = walk(search).find(el=>el.type === GenreCards);
  const genre = walk(GenreCards(genreBlock.props)).find(el=>el.props['data-genre']==='hip-hop');
  genre.props.onClick();
  assert.deepEqual(a.writes, [[0,'Hip-Hop']]);
  const b = hooks({query:'Hip-Hop'});
  const withQuery = walk(fixture(undefined, b.react).SearchPage({}));
  assert.equal(withQuery.find(el=>el.type==='input').props.value, 'Hip-Hop');
  const artistFilter = withQuery.find(el=>el.type==='button' && el.props.children==='Артисты');
  artistFilter.props.onClick();
  assert.deepEqual(b.writes, [[3,'artist']]);
});

test('Favorites badge is a navigational affordance in both views, and selected only on its route', () => {
  for (const [view, selected] of [[{type:'tab',tab:'library'},false],[{type:'liked_songs'},true]]) {
    const { LibraryPage, DesktopLibrary } = fixture(view);
    for (const markup of [html(LibraryPage), html(DesktopLibrary)]) {
      const row = markup.match(/<button[^>]*class="[^"]*spoty-liked-shortcut[^"]*"[^>]*>.*?<\/button>/)[0];
      assert.match(row, /spoty-liked-art[^>]*aria-hidden="true"/);
      assert.match(row, /Любимые треки/);
      assert.equal(row.includes('aria-current="page"'), selected);
      assert.doesNotMatch(row, /disabled|aria-pressed/);
    }
  }
  const routeLog = [];
  const desktop = fixture(undefined,hooks().react,routeLog).DesktopLibrary();
  walk(desktop).find(el=>el.props.className?.includes('spoty-liked-shortcut')).props.onClick();
  assert.equal(routeLog[0].type,'liked_songs');
  const library = fixture(undefined,hooks().react).LibraryPage({onSelectLikedSongs:()=>routeLog.push('open')});
  walk(library).find(el=>el.props.className?.includes('spoty-liked-shortcut')).props.onClick();
  assert.equal(routeLog[1],'open');
});

test('the Home Favorites shelf uses the same artwork without changing the route button', () => {
  const page = html(HomePage);
  const favorite = page.match(/<button[^>]*class="[^"]*spoty-liked-shortcut[^"]*"[^>]*>.*?<\/button>/)[0];
  assert.match(favorite,/spoty-liked-art--shelf/);
  assert.match(favorite,/Любимые треки/);
  assert.doesNotMatch(favorite,/aria-pressed|disabled/);
  let opened = false;
  const homeHooks = {...hooks().react, useRef: current=>({current})};
  const { HomePage: Direct } = load('pages/HomePage.tsx', {...homeDeps, react:homeHooks});
  walk(Direct({onSelectLikedSongs:()=>{ opened=true; }})).find(el=>el.props.className?.includes('spoty-liked-shortcut')).props.onClick();
  assert.equal(opened,true);
});
