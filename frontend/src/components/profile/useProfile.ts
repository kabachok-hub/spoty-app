import { useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { initial, profileKey, readProfile, type Profile, colors, badges } from './data';
import { VIDEO_PRESETS } from '../../store/customizationStore';

type Card = Omit<Profile,'avatar'|'shareTaste'|'shareNow'> & {public:boolean};
type Result = {card: Card|null; code: string|null; following: {code:string; nickname:string}[]};
export function validCode(raw:string) {
  const code=raw.trim().split('#profile=').pop() || '';
  return /^[\w-]{32}$/.test(code) ? code : '';
}
export function normalize(card:Partial<Card>):Profile {
  return {...initial,...card, color:colors.find(x=>x===card.color)||colors[0],
    badge:badges.find(x=>x===card.badge)||'',cover:VIDEO_PRESETS.find(v=>v.id===card.cover)?.id||''};
}
export function useProfile(uid:number) {
  const [profile,setProfile]=useState(()=>readProfile(uid));
  const [remote,setRemote]=useState<Result|null>(null);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  function persist(data:Profile,dirty=false) {
    setProfile(data);
    try {
      localStorage.setItem(profileKey(uid),JSON.stringify({...data,dirty}));
    } catch {setNotice('Не хватило места для локальной копии профиля.');}
  }
  useEffect(()=>{
    if (!uid) return;
    const controller=new AbortController();
    setBusy(true);
    apiClient.get<Result>('/profiles/me',{signal:controller.signal, timeout:6000}).then(({data})=>{
      if (controller.signal.aborted) return;
      setRemote(data);
      const local=readProfile(uid);
      if ((local as Profile & {dirty?:boolean}).dirty) setNotice('Есть локальные изменения. Сохрани их снова для синхронизации.');
      else if(data.card) persist({...local,...normalize(data.card),avatar:local.avatar,
        shareNow:local.shareNow,shareTaste:local.shareTaste});
    }).catch(()=>{if(!controller.signal.aborted) setNotice('Сервер профилей недоступен. Изменения останутся на этом устройстве.');})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});
    return ()=>controller.abort();
  },[uid]);
  async function save(next:Profile,isPublic:boolean) {
    const {nickname,status,bio,color,badge,cover,playlist,track}=next;
    const fields={nickname,status,bio,color,badge,cover,playlist,track};
    setBusy(true);setNotice('');
    try {
      if(uid && !remote) {
        persist(next,true);
        setNotice('Сохранено локально. Публичный профиль на сервере остался без изменений.');
        return true;
      }
      if(uid) {
        const {data}=await apiClient.put<Result>('/profiles/me',{...fields,public:isPublic,previous:remote?.code},{timeout:8000});
        setRemote(data);
      }
      persist(next);
      return true;
    } catch {
      
      setNotice('Не удалось подтвердить сохранение. Проверь подключение и повтори.');
      return false;
    } finally {setBusy(false);}
  }
  async function toggle(code:string) {
    if(!uid || !validCode(code))return;
    setBusy(true);setNotice('');
    const method=remote?.following.some(x=>x.code===code)?'delete':'put';
    try {setRemote((await apiClient.request<Result>({method,url:'/profiles/following/'+code,timeout:8000})).data);}
    catch {setNotice('Не удалось изменить подписку. Проверь доступ к профилю и сети.');}
    finally {setBusy(false);}
  }
  return {profile,remote,busy,notice,save,toggle,setNotice};
}

