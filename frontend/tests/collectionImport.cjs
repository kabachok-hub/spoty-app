const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { webcrypto } = require('node:crypto');
const { zipSync, strToU8 } = require('fflate');

function load(file, deps = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true,
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => deps[name], TextDecoder, TextEncoder,
    Uint8Array, crypto: webcrypto, setTimeout, clearTimeout });
  return exports;
}
const { parseMetadataCollection, readMetadataFiles } = load('collectionMetadataImport.ts');
const { readSpotifyExport } = load('spotifyExportFiles.ts', { fflate: require('fflate') });
const fromCSV = text => parseMetadataCollection([{name:'music.csv',text}]);
const list = (...args) => Array.from(...args);

test('local CSV accepts Cyrillic, BOM, semicolons, quotes and preserves playlist order', () => {
  const result = fromCSV('\uFEFFtype;название;исполнитель;альбом;плейлист\r\n'
    + 'playlist_track;"Тихая; ночь";Артист;Релиз;Микс\r\n'
    + '\r\nplaylist_track;"Он ""сказал""";Автор;;Микс\r\n'
    + 'playlist_track;"ТИХАЯ; НОЧЬ";артист;Релиз;микс\r\n'
    + 'playlist_track;"Тихая; ночь";Другой артист;;Микс\r\n'
    + 'artist;;Артист;;\r\ntrack;Только название;;;\r\nepisode;Подкаст;Автор;;');
  assert.equal(result.duplicates,1);
  assert.equal(result.unsupported,2);
  assert.deepEqual(list(result.library.artists, x=>x.name), ['Артист']);
  assert.deepEqual(list(result.library.playlists[0].tracks,x=>x.name), ['Тихая; ночь','Он "сказал"','Тихая; ночь']);
  assert.deepEqual(list(result.library.playlists[0].tracks,x=>x.artist), ['Артист','Автор','Другой артист']);
  assert.ok(result.library.playlists[0].tracks.every(x=>x.id === ''));
});

test('local parser excludes unsupported and malformed entries, with a bounded file format', async () => {
  assert.throws(()=>fromCSV('title,artist\n"незакрыто,Автор'),/кавычк/);
  assert.throws(()=>fromCSV('private,billing\nsecret,value'),/столбцы/);
  const a = parseMetadataCollection([{name:'music.json',text:JSON.stringify({
    artists:['Имя',{artist:'имя'}], tracks:[{title:'Песня',artist:'Артист'},
      {title:'Не песня',artist:'Автор',type:'episode'}], episodes:['pod'], albums:[{title:'Альбом',artist:'Артист'}],
    playlists:[{name:'Мой список',tracks:[{title:'Песня',artist:'Артист',type:'track'}]},{name:'Без треков',tracks:[]}],
    history:[{title:'История'}], billing:[{value:'sensitive fixture'}],
  })}]);
  assert.equal(a.duplicates,1);
  assert.equal(a.unsupported,4);
  assert.equal(a.library.tracks.length,1);
  assert.equal(a.library.albums.length,1);
  assert.equal(a.library.playlists[0].tracks[0].name,'Песня');
  assert.doesNotMatch(JSON.stringify(a), /sensitive fixture|Не песня/);
  await assert.rejects(readMetadataFiles([{ name:'personal.zip',size:10,text(){ throw Error('Must not read'); } }]),/полный архив/);
  await assert.rejects(readMetadataFiles([{ name:'music.csv',size:6*1024*1024,text(){ throw Error('Must not read'); } }]),/5 МБ/);
  assert.equal(fromCSV('title,artist\n\n').library.tracks.length,0);
});

function spoty() {
  const writes = [], reads = [], owned = [], saved = [], followed = [], playlistItems = new Map();
  const songs = [
    { id:'100', title:'Одна песня', artist_name:'Один артист', album_title:'Оригинал' },
    { id:'101', title:'Одна песня', artist_name:'Один артист', album_title:'Ремастер' },
    { id:'102', title:'Другая песня', artist_name:'Один артист', album_title:'Оригинал' },
  ];
  const api = {
    getMyFollowing: async () => [...followed],
    getMyFavorites: async () => [...saved],
    getPlaylist: async id=>({tracks:playlistItems.get(id).map(id=>({id}))}),
    getMyPlaylists: async () => [...owned],
    search: async (name,type) => { reads.push([name,type]); return type==='artist' ? {artists:[]} : {tracks:songs}; },
    addFavorite: async track => { writes.push(['favorite',track.id]); saved.push(track); },
    followArtist: async id => { writes.push(['follow',id]); followed.push({id}); },
    createPlaylist: async (name,description,isPublic) => {
      writes.push(['playlist',name,isPublic]);
      const p={id:'created-'+owned.length,title:name,description,is_owner:true};
      owned.push(p); playlistItems.set(p.id,[]); return p;
    },
    addBatchTracksToPlaylist: async (id,songs) => {
      writes.push(['batch',id,list(songs,x=>x.id)]);
      const stored = playlistItems.get(id);
      for (const song of songs) if (!stored.includes(song.id)) stored.push(song.id);
    },
  };
  return { ...load('spotifyImport.ts', { '../api/client': {api}, axios:{isAxiosError:e=>e?.isAxiosError} }),
    api, writes, reads, owned, saved, playlistItems };
}

test('official Spotify ZIP only reads music JSON, and counts episodes instead of treating them as music', async () => {
  const data = zipSync({
    'Account/Your Library.json':strToU8(JSON.stringify({tracks:[{track:'Песня',artist:'Артист'}],episodes:['skip']})),
    'Account/Playlist1.json':strToU8(JSON.stringify({playlists:[{ name:'Коллекция',items:[
      {track:{trackName:'Песня',artistName:'Артист'}},{episode:{name:'Подкаст'}},
    ] }]})),
    'Account/Payments.json':strToU8('not even valid JSON: must never be read'),
  });
  const files = await readSpotifyExport([{name:'account.zip',size:data.length,arrayBuffer:async()=>data.buffer}]);
  const { parseSpotifyLibrary, countUnsupportedSpotifyRows } = spoty();
  assert.equal(files.length,2);
  const library = parseSpotifyLibrary(files);
  assert.equal(library.tracks[0].name,'Песня');
  assert.equal(library.playlists[0].tracks.length,1);
  assert.equal(countUnsupportedSpotifyRows(files),2);
});

test('preview is read-only, ambiguous versions are not guessed, confirmed playlist is private and re-import does not duplicate', async () => {
  const s = spoty();
  const data = fromCSV('type,title,artist,album,playlist\n'
    + 'track,Одна песня,Один артист,Оригинал,\n'
    + 'track,Одна песня,Один артист,,\n'
    + 'playlist_track,Другая песня,Один артист,,Мой список\n'
    + 'playlist_track,Одна песня,Один артист,Ремастер,Мой список\n'
    + 'playlist_track,Одна песня,Один артист,Ремастер,Мой список');
  const matches = await s.importSpotifyLibrary(data.library, 1, ()=>1, ()=>{}, { source:'yandex',dryRun:true });
  assert.equal(matches.tracks,1);
  assert.equal(matches.playlists,1);
  assert.equal(matches.failures.length,1);
  assert.equal(s.writes.length,0);
  assert.ok(s.reads.length>0);

  const corrected = {...data.library,tracks:data.library.tracks.filter(t=>t.album)};
  await s.importSpotifyLibrary(corrected, 1, ()=>1, ()=>{}, { source:'yandex' });
  assert.deepEqual(s.writes.slice(0,3),[
    ['favorite','100'], ['playlist','Мой список',false], ['batch','created-0',['102','101']],
  ]);
  assert.match(s.owned[0].description,/^Импорт Яндекс Музыки · /);
  await s.importSpotifyLibrary(corrected, 1, ()=>1, ()=>{}, { source:'yandex' });
  assert.equal(s.owned.length,1);
  assert.equal(s.saved.length,1);
  assert.deepEqual(s.playlistItems.get('created-0'),['102','101']);
  const before = s.writes.length;
  const again = await s.importSpotifyLibrary(corrected, 1, ()=>1, ()=>{}, { source:'yandex',dryRun:true });
  assert.equal(again.existing.tracks,1);
  assert.equal(again.existing.playlists,1);
  assert.equal(s.writes.length,before);
  await assert.rejects(s.importSpotifyLibrary(corrected, 1, ()=>2, ()=>{}, { source:'yandex' }),/Аккаунт/);
  assert.equal(s.writes.length,before);
});

for(const source of ['spotify','yandex']) test(source+' retry after dropped write response is idempotent',async()=>{
 const s=spoty();
 const lib=fromCSV('type,title,artist,album,playlist\ntrack,Одна песня,Один артист,Оригинал,\nplaylist_track,Другая песня,Один артист,,Список').library;
 const run=()=>s.importSpotifyLibrary(lib,1,()=>1,()=>{},{source});
 const offline=Object.assign(new Error('offline'),{isAxiosError:true,code:'ERR_NETWORK'});
 for(const key of ['getMyFavorites','addFavorite','createPlaylist','addBatchTracksToPlaylist']){
   const fn=s.api[key];
   s.api[key]=async(...args)=>{await fn(...args);throw offline};
   await assert.rejects(run(),/временно недоступен/);
   s.api[key]=fn;
 }
 const result=await run();
 assert.equal(result.existing.tracks,1);
 assert.equal(result.existing.playlists,1);
 assert.equal(result.failures.length,0);
 await run();
 assert.equal(s.saved.length,1);
 assert.equal(s.owned.length,1);
 assert.deepEqual(s.playlistItems.get('created-0'),['102']);
 assert.equal(s.writes.length,3);
});
