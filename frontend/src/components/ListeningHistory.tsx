import { useEffect, useMemo, useRef, useState } from 'react';
import { X, ListRestart, Search, Play } from 'lucide-react';
import { apiClient } from '../api/client';
import type { Track } from '../api/types';
import { useUserStore } from '../store/userStore';
import { usePlayerStore } from '../store/playerStore';
import { useSettingsStore } from '../store/settingsStore';
import { artistBlocked, excludedFromMix } from '../store/recommendationPreferences';
import { historyBounds, HistoryRange, utcTime, replacedQueue } from './historyTime';
import './listeningHistory.css';

type Entry=Track & {played_at:string; event_id:number};
type Page={items:Entry[];before:number;feedback?:{completed:number;early_skip:number}};
type Snapshot={items:Track[];index:number};
const periods={today:'Сегодня',yesterday:'Вчера',week:'7 дней',month:'31 день'};

export default function ListeningHistory(){
  const owner=useUserStore(s=>s.user?.telegram_id);
  return <AccountHistory key={owner} owner={owner}/>;
}

function AccountHistory({owner}:{owner?:number}){
  const [open,setOpen]=useState(false);
  const [previous,setPrevious]=useState<Snapshot>();
  const sc=useSettingsStore(s=>s.soundcloudSearch);
  const authenticated=Boolean(owner && owner!==999999999);
  useEffect(()=>{
    function show(){setOpen(true);}
    window.addEventListener('spoty:history',show);
    // Ignore any queue inherited from a previous login until this account starts its own queue.
    let owned:Track[]|undefined;
    const stop=usePlayerStore.subscribe((next,last)=>{
      if(!authenticated || useUserStore.getState().user?.telegram_id!==owner || next.queue===last.queue) return;
      if(!next.queue.length){owned=undefined;return;}
      const started=next.currentTrack!==last.currentTrack && next.playedTrackIds.length===1;
      if (started && owned===last.queue && replacedQueue(last.queue,next.queue)) {
        setPrevious({items:last.queue,index:last.queueIndex});
      }
      if(started || owned===last.queue) owned=next.queue;
    });
    return ()=>{stop();window.removeEventListener('spoty:history',show);};
  },[authenticated,owner]);
  if(!open)return null;
  return <HistoryDialog key={String(sc)} sc={sc} authenticated={authenticated} previous={previous} close={()=>setOpen(false)}/>;
}

function HistoryDialog({sc,authenticated,previous,close}:{
  sc:boolean;authenticated:boolean;previous?:Snapshot;close:()=>void;
}){
  const ref=useRef<HTMLDialogElement>(null);
  const [period,setPeriod]=useState<HistoryRange>('today');
  const [query,setQuery]=useState('');
  const [rows,setRows]=useState<Entry[]>([]);
  const [feedback,setFeedback]=useState<Page['feedback']>();
  const [cursor,setCursor]=useState(0);
  const [busy,setBusy]=useState(authenticated);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [more,setMore]=useState(0);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{
    if(!authenticated)return;
    const ctrl=new AbortController();
    setBusy(true);setFailed(false);
    apiClient.get<Page>('/me/history/timeline',{params:{sc,before:cursor},signal:ctrl.signal}).then(({data})=>{
      if(ctrl.signal.aborted)return;
      if(!Array.isArray(data.items))throw Error();
      if(!cursor)setFeedback(data.feedback);
      setRows(old=>cursor?[...old,...data.items]:data.items);
      setMore(data.before);
    }).catch(()=>{if(!ctrl.signal.aborted)setFailed(true);}).finally(()=>{if(!ctrl.signal.aborted)setBusy(false);});
    return ()=>ctrl.abort();
  },[sc,cursor,attempt,authenticated]);

  const {start,end}=historyBounds(period);
  const visible=useMemo(()=>{
    const needle=query.trim().toLocaleLowerCase();
    return rows.filter(t=>{
      const ms=utcTime(t.played_at);
      return ms>=start && ms<end && !artistBlocked(t) &&
        (t.title+' '+t.artist_name).toLocaleLowerCase().includes(needle);
    });
  },[rows,query,start,end]);
  const incomplete=more>0 && rows.length>0 && utcTime(rows[rows.length-1].played_at)>=start;
  const allowed=(t:Track)=> (sc || !t.id.startsWith('sc_')) && !excludedFromMix(t);
  const queue=useMemo(()=>previous?.items.filter(allowed) ?? [],[previous,sc]);
  const restore=()=>{
    if(!previous || !queue.length)return;
    const index=previous.items.slice(0,previous.index).filter(allowed).length;
    usePlayerStore.getState().setQueue(queue,Math.min(index,queue.length-1),null);
    close();
  };
  return <dialog ref={ref} aria-labelledby="history-title" className="spoty-history" onCancel={close}
    onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="history-content">
      <header><h2 id="history-title">История прослушиваний</h2><button aria-label="Закрыть" onClick={close}><X size={20}/></button></header>
      {!authenticated ? <p>Войди через Telegram, чтобы увидеть историю.</p> : <>
        {feedback && <p>За всё время · Дослушано {feedback.completed} · Пропущено в начале {feedback.early_skip}</p>}
        {queue.length>0 && <button className="history-restore" onClick={restore}><ListRestart size={18}/>Вернуть и включить предыдущую очередь · {queue.length}</button>}
        <label><Search size={17}/><input type="search" aria-label="Поиск по истории" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Трек или исполнитель"/></label>
        <div className="history-ranges">{(Object.keys(periods) as HistoryRange[]).map(k=>
          <button key={k} aria-pressed={period===k} onClick={()=>setPeriod(k)}>{periods[k]}</button>)}</div>
        {incomplete && <p>Поиск по загруженным записям. Более ранние записи можно загрузить ниже.</p>}
        <div className="history-list" key={period+query}>
          {visible.map((row,index)=>{
            const when=new Date(utcTime(row.played_at));
            return <button key={row.event_id} onClick={()=>{
              usePlayerStore.getState().setQueue(visible,index,null);close();
            }}>
              <span><Play size={14}/>{row.cover_url && <img alt="" loading="lazy" src={row.cover_url} onError={e=>{e.currentTarget.hidden=true;}}/>}</span>
              <span><b>{row.title}</b><small>{row.artist_name}</small></span>
              <time dateTime={when.toISOString()}>{when.toLocaleString('ru-RU',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}</time>
            </button>;
          })}
          {!busy && !failed && !visible.length && <p>{incomplete?'В загруженной части совпадений нет.':'Записей не найдено.'}</p>}
          {busy ? <p role="status">Загружаем историю…</p> : failed ?
            <button onClick={()=>setAttempt(a=>a+1)}>Ошибка загрузки · Повторить</button> :
            incomplete && <button onClick={()=>setCursor(more)}>Загрузить ещё</button>}
        </div>
      </>}
    </div>
  </dialog>;
}
