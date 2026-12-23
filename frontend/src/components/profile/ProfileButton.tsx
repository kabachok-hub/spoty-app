import { useState, useEffect, useRef, useMemo, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Settings, X, Pencil, Share2, Play, History, BarChart3, Users } from 'lucide-react';
import { VIDEO_PRESETS } from '../../store/customizationStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useNavigationStore } from '../../store/navigationStore';
import { useUserStore } from '../../store/userStore';
import { usePlayerStore } from '../../store/playerStore';
import { api, apiClient } from '../../api/client';
import type { UserStats } from '../../api/types';
import { useArtistVisibility } from '../../hooks/useArtistVisibility';
import { useVisualMode, useDecorativeHidden } from '../../platform/visualPerformance';
import { AvatarCrop } from './AvatarCrop';
import { colors, badges, makeCard, taste, type Profile } from './data';
import { useProfile, validCode, normalize } from './useProfile';
import './profile.css';

export function ProfileButton({uid}:{uid:number}) {
  const account=useProfile(uid);
  const [open,setOpen]=useState(false);
  const {profile:p}=account;
  const user=useUserStore(s=>s.user);
  const photo=p.avatar || (uid ? user?.photo_url : '');
  const [photoFailed,setPhotoFailed]=useState(false);
  useEffect(()=>{setPhotoFailed(false);},[photo]);
  const name=p.nickname || (uid ? user?.first_name || user?.username : '') || 'Слушатель';
  useEffect(()=>{
    const show=()=>setOpen(true);
    const link=()=>{if(location.hash.startsWith('#profile=') && validCode(location.hash)) show();};
    link();
    window.addEventListener('spoty:profile',show);
    window.addEventListener('hashchange',link);
    return ()=>{window.removeEventListener('spoty:profile',show);window.removeEventListener('hashchange',link);};
  },[]);
  return <>
    <button onClick={()=>setOpen(true)} aria-label="Профиль и настройки" aria-expanded={open}
      className="flex items-center justify-center min-w-11 min-h-11 rounded-full bg-white/10 gap-2 px-2">
      {photo && !photoFailed?<img src={photo} alt="" onError={()=>setPhotoFailed(true)} className="rounded-full object-cover w-6 h-6"/>:
        <span className="w-6 h-6 rounded-full text-black text-xs font-bold grid place-items-center" style={{background:p.color}}>{Array.from(name)[0]}</span>}
      <span className="hidden sm:inline truncate max-w-[100px] text-sm">{name} {p.badge}</span>
    </button>
    {open && createPortal(<ProfileSheet uid={uid} account={account} onClose={()=>setOpen(false)}/>,document.body)}
  </>;
}

function Hero({profile:p,name,photo}:{profile:Profile;name:string;photo?:string}) {
  const [photoFailed,setPhotoFailed]=useState(false);
  useEffect(()=>{setPhotoFailed(false);},[photo]);
  const preset=VIDEO_PRESETS.find(v=>v.id===p.cover);
  const light=useVisualMode()==='economy';
  const hidden=useDecorativeHidden();
  return <section className="pf-hero" style={{'--pf':p.color} as CSSProperties}>
    {preset && (light || hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ? <img alt="" src={preset.previewUrl}/> : <video key={preset.id} muted autoPlay loop playsInline poster={preset.previewUrl} src={preset.videoUrl}/>)}
    <div>
      {photo && !photoFailed ? <img src={photo} alt="" onError={()=>setPhotoFailed(true)}/> : <strong>{Array.from(name)[0]}</strong>}
      <div><h2>{name} <span style={{color:p.color}}>{p.badge}</span></h2>
      {p.status && <p>{p.status}</p>}</div>
    </div>
    {p.bio && <p>{p.bio}</p>}
  </section>;
}

type Pane='main'|'edit'|'share'|'people';
function ProfileSheet({uid,account,onClose}:{uid:number;account:ReturnType<typeof useProfile>;onClose:()=>void}) {
  const {profile:p,remote,notice,busy,save,toggle,setNotice}=account;
  const ref=useRef<HTMLDialogElement>(null);
  const [pane,setPane]=useState<Pane>(location.hash.startsWith('#profile=')?'people':'main');
  const [draft,setDraft]=useState(p);
  const [publish,setPublish]=useState(false);
  const [stats,setStats]=useState<UserStats>();
  const user=useUserStore(s=>s.user);
  const liked=useUserStore(s=>s.favorites);
  const lists=useUserStore(s=>s.playlists);
  const followed=useUserStore(s=>s.followedArtists);
  const visible=useArtistVisibility();
  const tracks=useMemo(()=>liked.filter(visible.recording),[liked,visible]);
  const artists=followed.filter(visible.artist);
  const tags=useMemo(()=>taste(tracks),[tracks]);
  const current=usePlayerStore(s=>s.currentTrack);
  const playing=usePlayerStore(s=>s.isPlaying);
  const active=current && visible.recording(current) && playing ? current : undefined;
  const pin=tracks.find(t=>t.id===p.track);
  const playlist=lists.find(l=>l.id===p.playlist);
  const nav=useNavigationStore.getState();
  const name=(uid ? user?.first_name || user?.username : '') || 'Слушатель';
  const preview=pane==='edit'?draft:p;
  const [share,setShare]=useState({taste:false,now:false});
  const card=makeCard({...p,shareTaste:share.taste,shareNow:share.now},tags.map(([tag])=>tag),active);
  const [lookup,setLookup]=useState(validCode(location.hash));
  const [friend,setFriend]=useState<{code:string;profile:Profile}>();
  const [error,setError]=useState('');
  const [target,setTarget]=useState(validCode(location.hash));
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    let live=true;
    if(uid) api.getMyStats().then(s=>{if(live)setStats(s);}).catch(()=>{});
    return ()=>{live=false;dialog.close();};
  },[uid]);
  useEffect(()=>{ref.current?.scrollTo(0,0);},[pane]);
  useEffect(()=>{
    if(!target) return;
    let live=true;
    setError('Загружаем профиль…');setFriend(undefined);
    apiClient.get('/profiles/view/'+target,{timeout:8000}).then(({data})=>{
      if(live){setError('');setFriend({code:target,profile:normalize(data)});}
    }).catch(()=>{if(live){setError('Профиль закрыт или недоступен.');setTarget('');}});
    return ()=>{live=false;};
  },[target]);
  async function copy(value:string) {
    try {await navigator.clipboard.writeText(value);setNotice('Скопировано');}
    catch {setNotice('Выдели текст и скопируй вручную.');}
  }
  const link=remote?.code ? (location.protocol==='https:' ? location.origin+location.pathname+'#profile=' : '')+remote.code : '';
  const patch=(data:Partial<Profile>)=>setDraft({...draft,...data});
  return <dialog ref={ref} aria-label="Профиль Spoty" className="pf-sheet" style={{'--pf':preview.color} as CSSProperties}
    onCancel={e=>{e.preventDefault();if(pane==='main')onClose();else setPane('main');}}
    onKeyDown={e=>e.stopPropagation()}>
    <header>
      {pane==='main'?<b>Мой профиль</b>:<button onClick={()=>setPane('main')}>← Профиль</button>}
      <button aria-label="Закрыть профиль" onClick={onClose}><X size={20}/></button>
    </header>
    {notice && pane!=='edit' && <p role="status">{notice}</p>}
    {(pane==='main'||pane==='edit') && <Hero profile={preview} name={preview.nickname||name} photo={preview.avatar||(uid?user?.photo_url:'')}/>}
    {pane==='main' && <>
      <div className="pf-actions">
        <button className="pf-primary" disabled={busy} onClick={()=>{setNotice('');setDraft(p);setPublish(!!remote?.code);setPane('edit');}}><Pencil size={15}/>Изменить</button>
        <button onClick={()=>setPane('share')}><Share2 size={15}/>Поделиться</button>
        <button onClick={()=>setPane('people')}><Users size={15}/>Друзья</button>
      </div>
      <section className="pf-counts">{[[tracks.length,'Треки'],[artists.length,'Артисты'],[lists.length,'Плейлисты']].map(([n,label])=><div key={label}><b>{n}</b>{label}</div>)}</section>
      {active && <section><h3>Сейчас играет</h3>{active.artist_name} · {active.title}</section>}
      {(pin||playlist) && <section><h3>Закреплено</h3>
        {pin && <button onClick={()=>{usePlayerStore.getState().playTrack(pin,[pin]);onClose();}}><Play size={16}/> {pin.artist_name} · {pin.title}</button>}
        {playlist && <button onClick={()=>{nav.navigateTo({type:'playlist',playlistId:playlist.id});onClose();}}>{playlist.title} →</button>}
      </section>}
      <section><h3>Музыкальная ДНК</h3>
        {stats && <p>{Math.floor(stats.total_minutes)} мин · {stats.unique_tracks} уникальных треков · {stats.total_plays} прослушиваний</p>}
        {stats?.listener_vibe && <b>{stats.listener_vibe}</b>}
        {tags.length ? <><small>Жанры и настроения · число любимых треков</small>{tags.map(([tag,n])=>
          <div className="pf-tag" key={tag}><span>{tag}</span><meter min={0} max={tags[0][1]} value={n}/>{n}</div>)}</>:
          <p>Для разбора жанров нужны любимые треки с музыкальными тегами.</p>}
      </section>
      {artists.length>0 && <section><h3>Любимые исполнители</h3><div className="pf-actions">{artists.slice(0,8).map(a=>
        <button key={a.id} onClick={()=>{onClose();void nav.openArtist(a.id,a.name);}}>{a.name}</button>)}</div></section>}
      <div className="pf-actions">
        <button onClick={()=>{onClose();window.dispatchEvent(new Event('spoty:history'));}}><History size={16}/>История</button>
        {!!uid && <button onClick={()=>{onClose();nav.openStats();}}><BarChart3 size={16}/>Статистика</button>}
        <button onClick={()=>{onClose();useSettingsStore.getState().setSettingsOpen(true);}}><Settings size={16}/>Настройки</button>
        <button onClick={()=>{onClose();useSettingsStore.getState().setNotificationsOpen(true);}}>Уведомления</button>
      </div>
    </>}
    {pane==='edit' && <>
      <AvatarCrop apply={avatar=>patch({avatar})}/>
      {draft.avatar && <button onClick={()=>patch({avatar:''})}>Вернуть исходное фото</button>}
      <section>
        <label>Никнейм в Spoty<input value={draft.nickname} maxLength={32} placeholder={name} onChange={e=>patch({nickname:e.target.value})}/></label>
        <label>Статус<input value={draft.status} maxLength={72} onChange={e=>patch({status:e.target.value})}/></label>
        <label>О себе<textarea value={draft.bio} maxLength={220} onChange={e=>patch({bio:e.target.value})}/></label>
        <label>Обложка<select value={draft.cover} onChange={e=>patch({cover:e.target.value})}><option value="">Градиент</option>
          {VIDEO_PRESETS.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
        <h3>Цвет</h3><div className="pf-actions">{colors.map(color=><button key={color} aria-pressed={draft.color===color}
          aria-label={'Цвет '+color} style={{color}} onClick={()=>patch({color})}>⬤</button>)}</div>
        <h3>Значок</h3><div className="pf-actions">{badges.map(badge=><button key={badge} aria-pressed={draft.badge===badge}
          onClick={()=>patch({badge})}>{badge||'Без значка'}</button>)}</div>
      </section>
      <section>
        <label>Закрепить трек<select value={draft.track} onChange={e=>patch({track:e.target.value})}><option value="">Нет</option>
          {tracks.map(t=><option key={t.id} value={t.id}>{t.artist_name} · {t.title}</option>)}</select></label>
        <label>Закрепить плейлист<select value={draft.playlist} onChange={e=>patch({playlist:e.target.value})}><option value="">Нет</option>
          {lists.map(l=><option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
      </section>
      {uid ? <section>
        <h3>Приватность</h3>
        <p>Фото остаётся на устройстве. Остальные настройки профиля сохраняются в аккаунте Spoty.</p>
        {remote ? <><label><input type="checkbox" checked={publish} onChange={e=>setPublish(e.target.checked)}/>Открыть доступ по коду</label>
        <small>Любой с кодом увидит никнейм, статус, описание, значок, цвет и обложку. Закрытие профиля отменит подписки на него и отключит старый код.</small></>
        : <small>Нет связи с сервером профилей. Публичный доступ изменить нельзя.</small>}
      </section> : <p>Гостевой профиль сохраняется только на этом устройстве.</p>}
      {notice && <p role="alert">{notice}</p>}
      <div className="pf-actions pf-footer">
        <button className="pf-primary" disabled={busy || (publish && !draft.nickname.trim())} onClick={async()=>{
          if(await save({...draft,nickname:draft.nickname.trim()},publish)){setPane('main');}
        }}>{busy?'Сохраняем…':'Сохранить'}</button>
        <button onClick={()=>setPane('main')}>Отмена</button>
        {publish&&!draft.nickname.trim() && <small>Укажи никнейм для публикации</small>}
      </div>
    </>}
    {pane==='share' && <>
      <section><h3>Моя карточка</h3>
        <p>Скопируй текст и отправь его друзьям.</p>
        <label><input type="checkbox" checked={share.taste} disabled={!tags.length} onChange={e=>setShare({...share,taste:e.target.checked})}/>Добавить жанры и настроения</label>
        <label><input type="checkbox" checked={share.now} disabled={!active} onChange={e=>setShare({...share,now:e.target.checked})}/>Добавить текущий трек</label>
        <textarea readOnly value={card} rows={5} aria-label="Предпросмотр карточки"/>
        <button className="pf-primary" onClick={()=>void copy(card)}>Скопировать карточку</button>
      </section>
      <section><h3>Код профиля</h3>
        {link?<><input value={link} aria-label="Код профиля" readOnly/><button onClick={()=>void copy(link)}>Скопировать</button></>
          :<p>Для подписок войди в аккаунт и открой доступ по коду в разделе «Изменить».</p>}
      </section>
    </>}
    {pane==='people' && <>
      <section>
        <label>Код или ссылка друга<input value={lookup} maxLength={512} onChange={e=>setLookup(e.target.value)}/></label>
        <button disabled={!validCode(lookup)} onClick={()=>setTarget(validCode(lookup))}>Посмотреть</button>
        {error && <p role="status">{error}</p>}
      </section>
      {friend && <>
        <Hero name={friend.profile.nickname} profile={friend.profile}/>
        {uid && remote && remote.code!==friend.code ? <button className="pf-primary" disabled={busy} onClick={()=>void toggle(friend.code)}>
          {remote.following.some(a=>a.code===friend.code)?'Отписаться':'Подписаться'}
        </button>:!uid?<p>Для подписки войди в аккаунт.</p>:null}
      </>}
      <section><h3>Подписки на профили</h3>
        {remote?.following.length?remote.following.map(f=><button key={f.code} onClick={()=>{setLookup(f.code);setTarget(f.code);ref.current?.scrollTo(0,0);}}>{f.nickname}</button>):<p>Здесь появятся профили, на которые ты подпишешься.</p>}
      </section>
    </>}
  </dialog>;
}

