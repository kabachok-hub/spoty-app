import { useEffect, useRef } from 'react';
import { AlertCircle, Check, ChevronRight, X } from 'lucide-react';
import type { ImportSource } from '../../services/spotifyImport';
import './transfer.css';

export function ServiceMark({source}:{source:ImportSource}){
  return source==='spotify'?<svg viewBox="0 0 32 32" aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#1ed760"/>
    <g fill="none" stroke="#08140d" strokeLinecap="round">
      <path d="M6.2 11Q16 7.8 26 13" strokeWidth="3"/>
      <path d="M7.4 16.1Q16 13.5 24.3 18" strokeWidth="2.5"/>
      <path d="M8.6 21Q16 19 22.6 22.6" strokeWidth="2"/>
    </g></svg>:<svg viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="10" fill="#ffda38"/>
    <path d="M20 2l-1 10 8-7-5 9 9-2-9 5 7 3-9-1 3 8-6-6-3 10-1-10-8 7 5-10-9 2 9-5-7-3 9 1-3-9 6 7z" fill="#18140d"/>
  </svg>
}

type Stats={tracks:number;artists:number;albums:number;playlists:number};
type Props={source:ImportSource;progress:string;count?:[number,number];result?:Stats & {existing:Stats;failures:unknown[]};
  error:string;emptySections?:string[];skipped:string[];retry?:()=>void;cancel?:()=>void;close:()=>void};
export function TransferStage({source,progress,count,result,error,emptySections=[],skipped,retry,cancel,close}:Props){
  const ref=useRef<HTMLDialogElement>(null);
  const done=!!result||!!error;
  const partial=!!result && (!!result.failures.length||!!skipped.length);
  const service=source==='spotify'?'Spotify':'Яндекс Музыка';
  const waiting=!count && /вход|войди|браузер|открываю окно/i.test(progress) && !/вход выполнен/i.test(progress);
  const total=count?.[1]||0;
  const n=count?.[0]||0;
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  useEffect(()=>{if(done)ref.current?.querySelector<HTMLButtonElement>('.mt-finish')?.focus()},[done]);
  const sum=(s:Stats)=>s.artists+s.albums+s.playlists+s.tracks;
  const empty=!!result && sum(result)===0 && sum(result.existing)===0;
  return <dialog ref={ref} className="mt-stage" data-source={source} data-finished={done}
    aria-labelledby="mt-head" onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();if(done)close()}}>
    <div className="mt-body">
      <div className="mt-caption">{service}<ChevronRight size={14}/> Spoty</div>
      <div className="mt-orbit" aria-hidden="true">
        <div className="mt-waves">{Array.from({length:31},(_,i)=><i key={i} style={{animationDelay:-i*.118+'s',height:(8+Math.abs(Math.sin(i*1.7))*25)+'px'}}/>)}</div>
        <div className="mt-disc" key={done?'end':'start'}>{error||empty?<AlertCircle color="#ff9a86"/>:done?<Check size={42} strokeWidth={3}/>:<ServiceMark source={source}/>}</div>
      </div>
      <h2 id="mt-head">{error?'Перенос прерван':empty?'Ничего не перенесено':result?partial?'Перенесено частично':'Перенос завершён':waiting?source==='spotify'?'Войди в Spotify':'Войди в Яндекс ID':count?'Переносим музыку':'Читаем медиатеку'}</h2>
      <div role="status" className="mt-description">{error || (result ?
        'Добавлено '+Math.max(0,sum(result)-sum(result.existing))+' · Уже в медиатеке '+sum(result.existing) :
        progress||'Подключаемся к сервису…')}</div>
      {!done && <><progress aria-label="Ход переноса" max={total||1} value={total?n:undefined}/>
        {total>0 && <div className="mt-count">{n} из {total}<span>{Math.floor(n/total*100)}%</span></div>}
        {cancel?<button className="mt-stop" onClick={cancel}><X size={15}/>Отменить</button>:<small>Оставь Spoty открытым</small>}</>}
      {result && <div className="mt-stats">{(['tracks','artists','albums','playlists'] as const).map((k,i)=>
        <div key={k}><strong>{result[k]}</strong>{['Треки','Артисты','Альбомы','Плейлисты'][i]}</div>)}</div>}
      {result && !!emptySections.length && <small>Пустые разделы — {emptySections.join(', ')}.</small>}
      {partial && <small>{!!result.failures.length && 'Пропущено · '+result.failures.length+'. '}{!!skipped.length && 'Не удалось проверить — '+skipped.join(', ')+'. '}Подробности в настройках.</small>}
      {error && retry && <button className="mt-finish" onClick={retry}>Повторить перенос</button>}
      {done && <button className={retry?"mt-stop":"mt-finish"} onClick={close}>{partial?'К результатам':'Закрыть'}</button>}
    </div>
  </dialog>
}
