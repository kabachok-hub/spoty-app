import './compactPlayer.css';
import React, {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {Minus, Monitor, Smartphone, X, Maximize2, Play, Pause, SkipBack, SkipForward, Music} from 'lucide-react';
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
  const time=(n:number)=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
  const end=Number.isFinite(duration)&&duration>0?duration:0;
  const now=Math.min(end,Math.max(0,position||0));
  const windowAction=(action:'close'|'minimize')=>void nativeCall('mini',{action}).catch(exit);
  return createPortal(<div className="spoty-compact" role="region" aria-label="Мини-плеер">
    <div className="sc-cover">
      <Music size={28}/>
      {track?.cover_url && <img key={track.cover_url} src={track.cover_url} alt="" draggable={false}
        onError={e=>{e.currentTarget.hidden=true}}/>}
    </div>
    <div className="sc-info"><strong>{track?.title || 'Выбери трек'}</strong>
      <span>{track?.artist_name || 'Spoty'}</span></div>
    <div className="sc-window">
      <button title="Свернуть" aria-label="Свернуть" onClick={()=>windowAction('minimize')}><Minus size={15}/></button>
      <button aria-label="Развернуть Spoty" title="Развернуть Spoty (Esc)" onClick={exit}><Maximize2 size={14}/></button>
      <button title="Скрыть в трей" aria-label="Скрыть в трей" onClick={()=>windowAction('close')}><X size={16}/></button>
    </div>
    <div className="sc-playback">
      <button disabled={!track} aria-label="Предыдущий" onClick={()=>actions.prevTrack()}><SkipBack size={16} fill="currentColor"/></button>
      <button className="sc-toggle" disabled={!track} aria-label={playing?'Пауза':'Играть'} onClick={()=>actions.togglePlay()}>{playing?<Pause size={16} fill="currentColor"/>:<Play size={16} fill="currentColor"/>}</button>
      <button disabled={!track} aria-label="Следующий" onClick={()=>actions.nextTrack()}><SkipForward size={16} fill="currentColor"/></button>
    </div>
    <div className="sc-time">{time(now)} <span>/ {time(end)}</span></div>
    <input className="sc-seek" style={{'--progress':(end?100*now/end:0)+'%'} as React.CSSProperties}
      aria-label="Позиция" aria-valuetext={time(now)} type="range" min={0} step={0.1} disabled={!end} max={end||1}
      value={now} onChange={e=>actions.seek(Number(e.target.value))}/>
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

