import { nativeCall } from '../platform/nativeBridge';
import type { ImportSource, SpotifyLibrary } from './spotifyImport';

type Item = { credits?:{name:string,id:string}[]; category?:string; href:string; name:string; artist:string; album:string };
type Snapshot = { layout?:{yandex?:{busy?:boolean;empty?:boolean;failed?:boolean}}; missed?:number; home?:boolean; scroll?:number; expected?:number; path:string; rows:Item[]; end:boolean; height:number; signed:boolean };
type Reply = { id?:string; closed?:boolean; snapshot?:Snapshot };
const pause = (ms:number) => new Promise(resolve => setTimeout(resolve,ms));
const labels = {tracks:'Любимые треки',artists:'Исполнители',albums:'Альбомы',playlists:'Плейлисты'};
const clean = (s:unknown) => typeof s === 'string' ? s.trim().slice(0,250) : '';

export function yandexCardName(value:string, kind:string) {
  const name=clean(value).replace(/\s+/g,' ');
  const prefix=kind==='artists'?/^(артист|исполнитель|artist)\s+/i:
    kind==='albums'?/^(альбом|album)\s+/i:kind==='playlists'?/^(плейлист|playlist)\s+/i:/^(трек|track)\s+/i;
  const title=name.replace(/\s+(?:есть ваш лайк|вам нравится|you liked this|liked)$/i,'');
  return title!==name ? title.replace(prefix,'').trim() : name;
}

export async function collectLibrary(source:ImportSource, signal:AbortSignal, progress:(s:string)=>void) {
  const started = Date.now();
  const library:SpotifyLibrary = {tracks:[],artists:[],albums:[],playlists:[]};
  const skipped:string[] = [];
  const emptySections=new Set<string>();
  const creditIds=new Map<string,Set<string>>();
  let startedReading = false, total = 0, id:string|undefined;
  const check = () => {
    if (signal.aborted) throw Error('Перенос отменён.');
    if (Date.now()-started > 45*60_000 || total > 25000) throw Error('Медиатека слишком большая для одного сеанса. Используй импорт файла.');
  };
  const send = async (action:string,route?:string) => {
    const result = await nativeCall<Reply>('collection',{action,id,source,route});
    if (result.closed) throw Error('Окно закрыто. Перенос отменён.');
    return result;
  };
  const close = () => { if(id) void send('close').catch(()=>{}); };
  signal.addEventListener('abort',close,{once:true});
  async function read(route:string, label:string) {
    check();
    if (!id) {
      id=(await send('start',route)).id;
      if (!id) throw Error('Не удалось открыть браузер.');
      if(signal.aborted){close();check()}
    } else await send('go',route);
    if(startedReading) progress('Открываю «'+label+'»…');
    const all=new Map<string,Item>();
    let emptyReads=0,restarts=0,stable=0,previous='',lastChange=Date.now(), resumed=false, visibleSince=0;
    while (true) {
      check();
      await pause(650);
      check();
      const page=(await send('read')).snapshot;
      if(page?.home && resumed && source==='yandex') startedReading=true;
      if(page?.home && startedReading && route!=='/collection'){skipped.push(label);break;}
      if (page?.home && !resumed && !startedReading) {
        resumed=true;
        await send('go',route);
        lastChange=Date.now();
        continue;
      }
      const likesRedirect=source==='yandex' && (route==='/collection/tracks' || /^\/users\/[\w.-]+\/playlists\/3$/.test(route)) &&
        /^\/playlists\/lk\.[\w-]+$/.test(page?.path || '');
      if (page && (page.path===route || likesRedirect) && Array.isArray(page.rows)) {
        if(page.missed && !skipped.includes('Карточки без ссылки или исполнителя')) skipped.push('Карточки без ссылки или исполнителя');
        visibleSince ||= Date.now();
        if(source==='spotify' && route==='/collection/tracks' && !page.rows.length && !all.size){
          progress('Вход выполнен. Жду загрузки любимых треков…');
          if(Date.now()-visibleSince<45000)continue;
          if(!page.signed)throw Error('Spotify не показал медиатеку.');
        }
        if (page.rows.length || page.signed) startedReading=true;
        if(source==='yandex' && !all.size && !page.rows.length && startedReading){
          progress('Жду загрузки раздела «'+label+'»…');
          const state=page.layout?.yandex;
          if(page.signed && state?.empty && !state.failed && !state.busy && emptyReads>=3){
            emptySections.add(label);
            break;
          }
          if(++emptyReads>=(state?.failed?3:state?.busy?26:18)){
            if(!restarts){
              restarts++;
              emptyReads=0;
              progress('Повторно открываю «'+label+'»…');
              await send('go',route);
              lastChange=Date.now();
            }else{skipped.push(label);break;}
          }
          continue;
        }
        if(!startedReading && Date.now()-visibleSince>20000) throw Error('Страница открылась, но Spoty не увидел записи в разделе «'+label+'». Попробуй импорт файла.');
        for (const item of page.rows) {
          if (!item || typeof item.href!=='string' || item.href.length>300 || !clean(item.name)) continue;
          if(source==='spotify' && route==='/collection/tracks' && Array.isArray(item.credits)){
            for(const credit of item.credits){
              const key=clean(credit?.name).toLowerCase();
              if(!key || !/^[a-zA-Z0-9]{22}$/.test(credit?.id))continue;
              const ids=creditIds.get(key)||new Set<string>();
              ids.add(credit.id);
              creditIds.set(key,ids);
            }
          }
          const name=source==='yandex'?yandexCardName(item.name,route.split('/').pop() || ''):clean(item.name);
          if(!name)continue;
          if (!all.has(item.href)) total++;
          all.set(item.href,{category:item.category,href:item.href,name,artist:source==='yandex'?yandexCardName(item.artist,'artists').replace(/^(?:Артист|Исполнитель)\s+/i,''):clean(item.artist),album:clean(item.album)});
        }
        progress('Читаю «'+label+'» · '+all.size+(page.expected?' из '+page.expected:'')+' · всего найдено '+total);
        const marker=all.size+':'+page.height+':'+(page.scroll??0);
        if (previous!==marker) {previous=marker;stable=0;lastChange=Date.now();}
        else if(page.end && all.size && ++stable>=3) {
          if(source==='spotify' && page.expected && all.size<page.expected && restarts++<2){
            await send('go',route);
            previous='';lastChange=Date.now();stable=0;
            continue;
          }
          if(page.expected && all.size<page.expected) skipped.push(label+' ('+all.size+' из '+page.expected+')');
          break;
        }
      }
      if (!startedReading && Date.now()-started>600000) throw Error('Вход не подтверждён. Открой медиатеку после входа.');
      if(source==='spotify' && route==='/collection' && !all.size && Date.now()-lastChange>10500 && restarts++<1){
        await send('go',route);lastChange=Date.now();continue;
      }
      if (startedReading && Date.now()-lastChange>(source==='spotify' && (route==='/collection'||route==='/collection/tracks')?14500:8500)) {if(label!=='Моя медиатека')skipped.push(label);break;}
    }
    if(all.size)emptySections.delete(label);
    return [...all.values()];
  }
  const ref = ({href,name,artist,album}:Item) => ({
    name,artist,album,id:source==='spotify' && /^\/(track|artist|album)\/[a-zA-Z0-9]{22}$/.test(href) ? href.split('/')[2] : ''
  });
  try {
    progress(source==='yandex' ? 'Войди в Яндекс ID. После входа откроются плейлисты.' : 'Войди в Spotify. После входа откроются любимые треки.');
    const yandexLists = source==='yandex' ? await read('/collection/playlists',labels.playlists) : null;
    const liked = yandexLists?.find(p=>/^\/(?:users\/[\w.-]+\/playlists\/3|playlists\/lk\.[\w-]+)$/.test(p.href))
      ?? yandexLists?.find(p=>/^(мне нравится|любимые треки|liked songs|liked tracks)$/i.test(p.name));
    let overview:Item[]=[];
    for(const kind of ['tracks','artists','albums'] as const) {
      if(kind==='artists' && source==='spotify') overview=await read('/collection','Моя медиатека');
      const route = liked && kind==='tracks' ? liked.href : '/collection/'+kind;
      if(route){
        const entries=kind!=='tracks' && overview.some(r=>r.category===kind.slice(0,-1)) ? [] : await read(route,labels[kind]);
        if(kind==='tracks' && liked && !entries.length){
          entries.push(...await read('/collection/tracks',labels.tracks));
        }
        if(kind!=='tracks') for(const item of overview.filter(r=>r.category===kind.slice(0,-1))){
          if(!entries.some(r=>r.href===item.href || (r.name===item.name && r.artist===item.artist))) entries.push(item);
        }
        if(entries.length && skipped.includes(labels[kind])) skipped.splice(skipped.indexOf(labels[kind]),1);
        library[kind]=entries.map(ref)
        if(kind==='artists' && source==='spotify')for(const artist of library.artists){
          const ids=creditIds.get(artist.name.toLowerCase());
          if(!artist.id && ids?.size===1)artist.id=[...ids][0];
        }
      }
    }
    const lists=yandexLists ?? (overview.some(r=>r.category) ? [] : await read('/collection/playlists',labels.playlists));
    for(const item of overview.filter(r=>r.category==='playlist'))if(!lists.some(r=>r.href===item.href))lists.push(item);
    if(lists.length && skipped.includes(labels.playlists)) skipped.splice(skipped.indexOf(labels.playlists),1);
    if(overview.length && skipped.includes('Моя медиатека')) skipped.splice(skipped.indexOf('Моя медиатека'),1);
    for(const playlist of lists){
      if(playlist===liked) continue;
      if(!/^\/(playlists?\/(?:lk\.)?[\w-]+|users\/[\w.-]+\/playlists\/\d+)$/.test(playlist.href)) continue;
      const tracks=(await read(playlist.href,playlist.name)).map(ref);
      if(tracks.length) library.playlists.push({key:source==='spotify'?playlist.href.split('/')[2]:playlist.href,name:playlist.name,tracks,description:''});
    }
    check();
    if(source==='yandex' && !Object.values(library).some(items=>items.length)){
      if(emptySections.size && !skipped.length)throw Error('В Яндекс Музыке нет сохранённых записей для переноса.');
      throw Error('Яндекс Музыка не показала доступных записей после повторной загрузки. Медиатека Spoty осталась без изменений.');
    }
    if(!Object.values(library).some(items=>items.length)) throw Error('Сайт не показал записи медиатеки. Попробуй импорт файла.');
    return {library,skipped:[...new Set(skipped)],emptySections:[...emptySections].filter(label=>!skipped.includes(label))};
  } finally {
    signal.removeEventListener('abort',close);
    close();
  }
}
