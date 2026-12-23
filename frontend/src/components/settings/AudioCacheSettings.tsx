import { useEffect, useState } from 'react';
import { nativeCall } from '../../platform/nativeBridge';

type Status = { limit: number; bytes: number; count: number; direct: boolean };
const options = [[0,'Выкл.'],[500,'500 МБ'],[1024,'1 ГБ'],[3072,'3 ГБ'],[5120,'5 ГБ']] as const;

export function AudioCacheSettings() {
  const [status,setStatus] = useState<Status>();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState(false);
  async function update(data = {}) {
    setBusy(true);
    try { setStatus(await nativeCall<Status>('audioCache',data)); setError(false); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ void update(); },[]);
  const mb = (status?.bytes || 0)/1048576;
  return <section className="rounded-2xl border border-white/10 bg-white/[.03] p-4 mt-4 space-y-3">
    <h3 className="text-sm font-semibold">Кэш музыки на компьютере</h3>
    <p className="text-xs text-zinc-400">Spoty сохраняет прослушанные треки на диск и готовит следующий во время воспроизведения. Если места не хватает, первыми удаляются давно не звучавшие треки.</p>
    <div className="flex flex-wrap gap-2">{options.map(([limit,label])=>
      <button key={limit} disabled={busy} aria-pressed={status?.limit===limit} onClick={()=>update({limit})}
        className={'rounded-xl border px-3 py-2 text-xs font-semibold '+(status?.limit===limit?'border-emerald-400/50 bg-emerald-400/10 text-emerald-300':'border-white/10 hover:bg-white/5')}>{label}</button>)}</div>
    {status && <>
      {!!status.limit && <><div className="h-1.5 rounded-full bg-white/10 overflow-hidden"><div className="bg-emerald-400 h-full" style={{width:Math.min(100,100*mb/status.limit)+'%'}}/></div>
      <div className="flex items-center justify-between gap-3 text-xs"><span>{mb.toFixed(1)} МБ · {status.count} треков</span>
      <button className="rounded-lg border border-white/15 px-3 py-2 disabled:opacity-40" disabled={busy||!status.count} onClick={()=>update({clear:true})}>Очистить кэш</button></div></>}
      <label className="flex items-center justify-between gap-4 text-sm"><span>Прямая загрузка
      <span className="block text-xs text-zinc-400 mt-1">Spoty ищет прямую ссылку для каждого трека и проверяет запись. Источник увидит ваш IP. Если запись не подходит или недоступна, трек загрузится через сервер Spoty.</span></span>
      <input type="checkbox" className="accent-emerald-400" checked={status.direct} disabled={busy} onChange={event=>update({direct:event.target.checked})}/></label>
      <p className="text-xs text-zinc-400">Отключение очищает кэш. Скачанные вручную песни останутся.</p>
    </>}
    {error && <p role="alert" className="text-xs text-rose-300">Не удалось обновить кэш. Проверьте свободное место.</p>}
  </section>;
}

