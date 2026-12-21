import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Monitor, Smartphone, X, Maximize2, Play, Pause, SkipBack, SkipForward, Music} from 'lucide-react';
import {apiClient} from '../api/client';
import {usePlayerStore} from '../store/playerStore';
import {useSettingsStore} from '../store/settingsStore';
import {useUserStore} from '../store/userStore';
import {nativeCall} from '../platform/nativeBridge';
import {DialogSurface} from './ui/DialogSurface';

type Device = {here:boolean; age:number; kind:string};
const sessionKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');

function Compact({exit}:{exit:()=>void}){
  const track=usePlayerStore(s=>s.currentTrack);
  const position=usePlayerStore(s=>s.currentTime);
  const duration=usePlayerStore(s=>s.duration);
  const playing=usePlayerStore(s=>s.isPlaying);
  const actions=usePlayerStore.getState();
  const control='grid place-items-center rounded-full h-9 w-9 hover:bg-white/10 disabled:opacity-40';
  return createPortal(<div style={{zIndex:2147483647,background:'linear-gradient(112deg, #1d2729, #101114 75%)'}}
    className="fixed inset-0 flex items-center gap-2 p-3 text-white" role="region" aria-label="Мини-плеер">
    {track?.cover_url?<img src={track.cover_url} alt="" className="h-12 w-12 object-cover rounded-lg"/>:<Music/>}
    <div className="flex-1 min-w-0"><strong className="block truncate text-sm">{track?.title || 'Выбери трек'}</strong>
      <span className="block truncate text-xs text-zinc-400">{track?.artist_name || 'Spoty'}</span></div>
    <div className="flex">
      <button className={control} disabled={!track} aria-label="Предыдущий" onClick={()=>actions.prevTrack()}><SkipBack size={17}/></button>
      <button className={control+' bg-white text-black hover:!bg-zinc-200'} disabled={!track} aria-label={playing?'Пауза':'Играть'} onClick={()=>actions.togglePlay()}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
      <button className={control} disabled={!track} aria-label="Следующий" onClick={()=>actions.nextTrack()}><SkipForward size={17}/></button>
      <button className={control} aria-label="Развернуть Spoty" title="Развернуть Spoty" onClick={exit}><Maximize2 size={16}/></button>
    </div>
    <input className="absolute bottom-1 left-3 h-2 cursor-pointer" style={{width:'calc(100% - 24px)',accentColor:'var(--accent-color,#60ecad)'}} aria-label="Позиция" type="range" min={0} disabled={!duration} max={duration || 1} value={Math.min(position,duration)||0} onChange={e=>actions.seek(Number(e.target.value))}/>
  </div>,document.body);
}

export default function ClientTools(){
  const id=useUserStore(s=>s.user?.telegram_id);
  const [mini,setMini]=useState(false);
  const [open,setOpen]=useState(false);
  const [clients,setClients]=useState<Device[]|null>(null);
  const [error,setError]=useState('');
  useEffect(()=>{
    const devices=()=>setOpen(true);
    function escape(e:KeyboardEvent){if(mini && e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();void mode(false)}}
    const compact=()=>{if(window.SpotyDesktop) void mode(true)};
    window.addEventListener('spoty:devices',devices);
    window.addEventListener('spoty:mini',compact);
    window.addEventListener('keydown',escape,true);
    return ()=>{window.removeEventListener('spoty:devices',devices);window.removeEventListener('spoty:mini',compact);window.removeEventListener('keydown',escape,true)};
  },[mini]);
  async function mode(enabled:boolean){
    try{
      const answer=await nativeCall('mini',{enabled});
      useSettingsStore.getState().setSettingsOpen(false);
      setMini(answer.enabled);
      setError('');
    }catch{setError('Не удалось изменить размер окна. Выйди из полноэкранного режима и попробуй снова.');setOpen(true)}
  }
  useEffect(()=>{
    setClients(null);
    if(!id || id===999999999) return;
    let active=true;
    const slot='spoty-device-'+id;
    let key=sessionKey();
    try{key=localStorage.getItem(slot)||key;localStorage.setItem(slot,key)}catch{}
    const kind=window.SpotyDesktop?'Windows':window.SpotyAndroid?'Android':(window as any).Telegram?.WebApp?.initData?'Telegram':'Web';
    const ping=async()=>{
      if(document.hidden)return;
      try{
        const {data}=await apiClient.post<Device[]>('/me/history/devices',{kind,key},{timeout:8000});
        if(active)setClients(data);
      }catch{if(active)setClients([])}
    };
    void ping();
    const timer=setInterval(ping,open?15000:90000);
    document.addEventListener('visibilitychange',ping);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',ping)};
  },[id,open]);
  function close(){setOpen(false);setError('')}
  return <>
    {mini&&<Compact exit={()=>void mode(false)}/>}
    {open&&<DialogSurface title="Устройства" onClose={close} className="rounded-3xl p-6 text-white bg-[#17191d] w-[min(94vw,440px)]">
      <div className="flex items-center justify-between mb-3"><h2 className="text-xl font-bold">Устройства</h2><button onClick={close} aria-label="Закрыть" className="p-2"><X/></button></div>
      {error&&<p role="alert">{error}</p>}
      <p className="text-sm text-zinc-400 mb-4">{!id||id===999999999?'Войди через Telegram, чтобы увидеть свои устройства.':'Здесь видны приложения Spoty с поддержкой этой функции, открытые за последние три минуты.'}</p>
      {id&&id!==999999999&&(!clients?'Проверяем…':!clients.length?'Список временно недоступен':clients.map((item,i)=><div className="flex items-center gap-3 p-3 bg-white/5 rounded-xl mb-2" key={i}>
        {item.kind==='Android'?<Smartphone/>:<Monitor/>}<strong>{item.kind}</strong><span className="ml-auto text-sm text-emerald-300">{item.here?'Это устройство':item.age+' с назад'}</span>
      </div>))}
      <p className="mt-4 text-xs text-zinc-400">Для общей медиатеки войди в один аккаунт. На каждом устройстве воспроизведение управляется отдельно.</p>
    </DialogSurface>}
  </>
}

