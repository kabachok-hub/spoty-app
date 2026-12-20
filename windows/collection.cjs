const { BrowserWindow } = require('electron');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs'), path = require('node:path');
const reader = fs.readFileSync(path.join(__dirname,'renderer','collection-reader.js'),'utf8');
let active;
function destination(base, route) {
  if (base==='https://open.spotify.com' && route==='/collection') return base+route;
  if (!/^\/(collection\/(tracks|artists|albums|playlists)|playlists?\/(?:lk\.)?[\w-]+|users\/[\w.-]+\/playlists\/\d+)$/.test(route)) throw Error('Invalid collection');
  return base + route;
}
async function collection(parent, data) {
  const { action, source, route, id } = data;
  if (action === 'start') {
    if (active || !['spotify','yandex'].includes(source)) throw Error('Invalid import');
    const base=source==='spotify'?'https://open.spotify.com':'https://music.yandex.ru';
    const target=destination(base,route);
    const win=new BrowserWindow({parent, width:1080,height:800,autoHideMenuBar:true,
      webPreferences:{backgroundThrottling:false,partition:'library-'+randomUUID(),sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,devTools:false}});
    const wc=win.webContents;
    if(source==='spotify') wc.setZoomFactor(0.8);
    const session=wc.session;
    const current={id:randomUUID(),win,base,target};
    active=current;
    session.setPermissionRequestHandler((_w,_p,reply)=>reply(false));
    session.setPermissionCheckHandler(()=>false);
    session.on('will-download',event=>event.preventDefault());
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    function allowed(event,url) {
      const u=new URL(url);
      const domains=source==='spotify'?['spotify.com']:['yandex.ru','yandex.com','ya.ru','yandexmusic.ru'];
      if(u.protocol!=='https:' || u.port || !domains.some(d=>u.hostname===d || u.hostname.endsWith('.'+d))) event.preventDefault();
    }
    wc.on('will-navigate',allowed);
    wc.on('will-redirect',allowed);
    win.on('page-title-updated',e=>e.preventDefault());
    wc.on('did-navigate',(_,url)=>{ if(!win.isDestroyed())win.setTitle('Spoty  ·  '+new URL(url).origin); });
    win.once('closed',()=>{ if(active===current)active=null; void session.clearStorageData().catch(()=>{}); });
    const startUrl = source === 'spotify'
      ? 'https://accounts.spotify.com/login?continue=' + encodeURIComponent(target)
      : 'https://passport.yandex.ru/auth?retpath=' + encodeURIComponent(target);
    void win.loadURL(startUrl).catch(()=>{});
    return {id:current.id};
  }
  if (!active || active.id!==id) return {closed:true};
  const {win,base}=active, wc=win.webContents;
  if(action==='close'){win.destroy();return {};}
  if(action==='go'){
    active.target=destination(base,route);
    void win.loadURL(active.target).catch(()=>{});
    return {};
  }
  if(action!=='read') throw Error('Unknown import request');
  if(wc.isLoadingMainFrame() || !wc.getURL().startsWith(base+'/')) return {};
  const url=new URL(wc.getURL());
  const routeNow=url.pathname.replace(/^\/intl-[a-z-]+\//,'/').replace(/\/$/,'');
  const likesRedirect=base==='https://music.yandex.ru' && /^\/playlists\/lk\.[\w-]+$/.test(routeNow) &&
    (active.target===base+'/collection/tracks' || /^\/users\/[\w.-]+\/playlists\/3$/.test(active.target.slice(base.length)));
  if(!likesRedirect && base+routeNow!==active.target && !['','/home','/collection'].includes(routeNow))return {};
  try {
    const snapshot=await wc.executeJavaScriptInIsolatedWorld(101,[{code:reader}]);
    if(snapshot?.rows && !win.isDestroyed()){
      if(!active || active.win!==win) return {};
      if(!active.hidden && (snapshot.rows.length || (base==='https://open.spotify.com' && snapshot.signed))){
        active.hidden=true;
        win.hide();
        if(!parent.isDestroyed())parent.focus();
      }
      if(active.lastPath!==snapshot.path){
        active.lastPath=snapshot.path;
        active.seen=new Set();
      }
      for(const row of snapshot.rows)active.seen.add(row.href);
      const section=({'/collection/tracks':'Любимые треки','/collection/artists':'Исполнители','/collection/albums':'Альбомы','/collection/playlists':'Плейлисты'})[snapshot.path]||'Плейлист';
      win.setTitle('Spoty  ·  '+url.origin+'  ·  '+section+'  ·  '+(active.seen.size?'Найдено '+active.seen.size:'Читаю список…'));
    }
    return {snapshot};
  } catch {return {};}
}
module.exports={collection};
